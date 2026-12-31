import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  BattlefieldState,
  ItemData,
  MapToken,
  MasterActionRequest,
  PokemonInstance,
  RoomMapScene,
  RoomMapState,
} from '../types';
import itemsData from '../../public/data/items.json';
import pokedexData from '../../public/data/pokedex.json';
import type { RoomDocument, RoomPlayerEntry } from './roomHelpers/shared';
import firestoreRulesText from '../../firestore.rules?raw';

const firestoreMocks = vi.hoisted(() => {
  const writeBatchRecords: Array<{ deletedPaths: string[]; committed: boolean }> = [];
  const createDefaultWriteBatch = () => {
    const deletedPaths: string[] = [];
    const record = { deletedPaths, committed: false };
    writeBatchRecords.push(record);
    return {
      delete: vi.fn((ref: { path?: string }) => {
        deletedPaths.push(ref?.path ?? '');
      }),
      commit: vi.fn(async () => {
        record.committed = true;
      }),
    };
  };
  return {
    runTransaction: vi.fn(),
    updateDoc: vi.fn(),
    setDoc: vi.fn(),
    deleteDoc: vi.fn(),
    getDoc: vi.fn(),
    getDocs: vi.fn(),
    onSnapshot: vi.fn(),
    writeBatchRecords,
    createDefaultWriteBatch,
    writeBatch: vi.fn(() => createDefaultWriteBatch()),
    query: vi.fn((target: unknown, ...constraints: unknown[]) => ({
      type: 'query',
      target,
      constraints,
    })),
    where: vi.fn((field: string, op: string, value: unknown) => ({
      type: 'where',
      field,
      op,
      value,
    })),
    limit: vi.fn((count: number) => ({
      type: 'limit',
      count,
    })),
    doc: vi.fn((...args: unknown[]) => ({
      type: 'document',
      path: args.filter((a) => typeof a === 'string').join('/'),
    })),
    collection: vi.fn((...args: unknown[]) => ({
      type: 'collection',
      path: args.filter((a) => typeof a === 'string').join('/'),
    })),
  };
});

const authMocks = vi.hoisted(() => ({
  authInstance: { currentUser: { uid: 'uid-player-1' } as { uid: string } | null },
  ensureAuthenticated: vi.fn(async () => authMocks.authInstance.currentUser?.uid ?? null),
}));

vi.mock('firebase/firestore', () => ({
  collection: firestoreMocks.collection,
  deleteDoc: firestoreMocks.deleteDoc,
  doc: firestoreMocks.doc,
  getDoc: firestoreMocks.getDoc,
  getDocs: firestoreMocks.getDocs,
  limit: firestoreMocks.limit,
  onSnapshot: firestoreMocks.onSnapshot,
  query: firestoreMocks.query,
  runTransaction: firestoreMocks.runTransaction,
  setDoc: firestoreMocks.setDoc,
  updateDoc: firestoreMocks.updateDoc,
  where: firestoreMocks.where,
  writeBatch: firestoreMocks.writeBatch,
}));

vi.mock('./firebase', () => ({
  getFirebaseDb: vi.fn(() => ({ __mockDb: true })),
  getFirebaseAuth: vi.fn(() => authMocks.authInstance),
  getCurrentAuthUid: vi.fn(() => authMocks.authInstance.currentUser?.uid ?? null),
  ensureFirebaseAuth: authMocks.ensureAuthenticated,
  getRoomDocRef: vi.fn((code: string) => ({
    type: 'document',
    path: `rooms/${code}`,
  })),
  isFirebaseConfigured: vi.fn(() => true),
}));

import {
  ALLOWED_STAT_MODIFIER_KEYS,
  PLAYER_AUTH_MISMATCH_ERROR,
  SEAT_RECLAIM_DUPLICATE_SEAT_ERROR,
  applyBagItemInRoomTransaction,
  applyRoomBatonPassSwitchTransaction,
  applyRoomEntryAbilityPromptTransaction,
  applyRoomTransactionUpdate,
  bindRoomPlayerSeatTransaction,
  buildFreshRoomDocument,
  buildPlayerSyncFirestoreFields,
  buildPlayerSyncSubcollectionFields,
  buildUidBoundPlayerId,
  claimRoomCapturedWildTransaction,
  commitRoomCombatHitResolutionTransaction,
  commitRoomCombatantSwitchTransaction,
  commitRoomEndRoundTransaction,
  commitRoomMultiTargetCombatHitTransaction,
  createLiveRoom,
  deleteAllRoomMapAssets,
  deleteLiveRoom,
  deployRoomMultiKoReplacementsTransaction,
  executeRoomMapActionTransaction,
  fetchRoomMapAsset,
  fetchRoomSubcollectionPlayerIds,
  grantRoomGroupRewardTransaction,
  joinLiveRoom,
  masterUpdateRoomPlayerPokemonTransaction,
  masterUpdateRoomPlayerTrainerTransaction,
  mergePlayerEntryThreeWay,
  migrateLegacyRoomPlayersToSubcollection,
  mutateRoomMapStateTransaction,
  patchRoomMapTokenWithSheetTransaction,
  patchRoomPokemonTransaction,
  PLAYER_ALLOWED_LIVE_BATTLE_PATCH_KEYS,
  releaseRoomPlayerSeatTransaction,
  restoreRoomFromSnapshotTransaction,
  RoomImageBudgetLimitError,
  runRoomGroupRestTransaction,
  saveRoomMapAsset,
  submitRoomIntent,
  subscribeToRoomIntents,
  subscribeToRoomPlayers,
  syncPlayerEntry,
  tradeRoomPokemonTransaction,
  transferRoomItemTransaction,
  transferRoomMoneyTransaction,
  updateOwnPlayerEntryTransaction,
  validateAndApplyRoomIntent,
  type RoomIntentDocument,
} from './roomService';
import {
  MapAuthorizationError,
  applyClaimCapturedWildInRoomDoc,
  applyCombatHitResolutionInRoomDoc,
  applyMultiTargetCombatHitInRoomDoc,
  exportLiveRoomSnapshotJson,
  normalizeRoomMapState,
  type LiveRoomCampaignSnapshot,
} from './roomHelpers';
import { estimateSerializedDocumentBytes } from '../utils/mapImage';
import {
  MAX_DICE_POOL,
  MAX_EXTENDED_CHECK_DICE,
  createContestState,
  createExtendedCheck,
  rollContestAppeal,
  rollContestIntroduction,
  rollDicePool,
} from '../engine';
import type { PokemonSpecies } from '../types';

function makePokemon(instanceId: string, nickname: string): PokemonInstance {
  return {
    instanceId,
    speciesId: 'pikachu',
    nickname,
    rank: 'rookie',
    gender: 'male',
    nature: 'Jolly',
    abilityId: 'static',
    heldItem: 'oran-berry',
    currentHp: 10,
    maxHp: 10,
    currentWill: 4,
    maxWill: 4,
    statuses: [],
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 2,
      insight: 2,
    },
    social: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: {
      brawl: 1,
      channel: 1,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 1,
      stealth: 1,
      charm: 1,
      etiquette: 1,
      intimidate: 1,
      perform: 1,
    },
    knownMoveIds: ['thunder-shock'],
    happiness: 2,
    loyalty: 2,
    battles: 0,
    victories: 0,
    customNotes: '',
    isFainted: false,
  } as unknown as PokemonInstance;
}

function makeRoom(): RoomDocument {
  const room = buildFreshRoomDocument({
    roomCode: 'SUBC-1001',
    hostId: 'master-host',
    masterUid: 'uid-master',
    trainerName: 'Prof. Oak',
    trainerRank: 'master',
    defenseMode: 'videogame',
    patchId: 'init-subc',
    now: 1000,
  });
  room.players['player-1'] = {
    playerId: 'player-1',
    authUid: 'uid-player-1',
    trainerName: 'Ash',
    trainerRank: 'rookie',
    role: 'player',
    team: [makePokemon('p1-mon-a', 'Sparky')],
    pcBox: [],
    inventory: { potion: 3 },
    money: 500,
    joinedAt: 1001,
    updatedAt: 1001,
    lastPatchId: 'p1-init',
  };
  room.players['player-2'] = {
    playerId: 'player-2',
    authUid: 'uid-player-2',
    trainerName: 'Misty',
    trainerRank: 'rookie',
    role: 'player',
    team: [makePokemon('p2-mon-a', 'Staryu')],
    pcBox: [],
    inventory: { potion: 1 },
    money: 200,
    joinedAt: 1002,
    updatedAt: 1002,
    lastPatchId: 'p2-init',
  };
  room.arena.battleStatus = 'active';
  room.arena.attackerId = 'player-1:p1-mon-a';
  room.arena.defenderId = 'player-2:p2-mon-a';
  room.arena.battlefield = {
    ...(room.arena.battlefield ?? {}),
    terrain: 'none',
    allySideIds: ['player-1:p1-mon-a'],
    foeSideIds: ['player-2:p2-mon-a'],
  } as BattlefieldState;
  const mapState: RoomMapState = {
    activeMapId: 'map-1',
    round: 1,
    maps: [
      {
        id: 'map-1',
        name: 'Route 1',
        mode: 'tactical',
        backgroundKind: 'grid',
        aspectRatio: '16:9',
        showGrid: true,
        snapToGrid: true,
        gridCols: 10,
        gridRows: 10,
        metersPerCell: 2,
        terrain: {},
        fogEnabled: true,
        fogCells: ['1_1'],
        hotspots: [],
        tokens: [
          {
            id: 'tok-p1',
            kind: 'trainer',
            affiliation: 'ally',
            name: 'Ash',
            x: 1,
            y: 1,
            size: 1,
            color: '#e11d48',
            ownerPlayerId: 'player-1',
            currentHp: 10,
            maxHp: 10,
            statuses: [],
            hidden: false,
            notes: '',
            movementCells: 4,
            initiative: 5,
          } as unknown as MapToken,
          {
            id: 'tok-p2',
            kind: 'trainer',
            affiliation: 'ally',
            name: 'Misty',
            x: 4,
            y: 4,
            size: 1,
            color: '#2563eb',
            ownerPlayerId: 'player-2',
            currentHp: 10,
            maxHp: 10,
            statuses: [],
            hidden: false,
            notes: '',
            movementCells: 4,
            initiative: 5,
          } as unknown as MapToken,
        ],
        updatedAt: 1000,
      } as unknown as RoomMapScene,
    ],
    updatedAt: 1000,
  };
  room.mapState = mapState;
  room.extendedCheck = {
    id: 'ec-1',
    title: 'Climb Mt. Moon',
    targetSuccesses: 5,
    currentSuccesses: 0,
    currentRound: 1,
    status: 'active',
    contributions: [],
    createdAt: 1000,
  };
  room.masterRequest = {
    id: 'req-1',
    kind: 'skill_check',
    prompt: 'Roll Alert',
    attribute: 'insight',
    skill: 'alert',
    targetPlayerIds: 'all',
    createdAt: 1000,
    completedBy: [],
  } as unknown as MasterActionRequest;
  room.wildRoster = [makePokemon('wild-1', 'Pidgey')];
  return room;
}

describe('Player subcollection isolation & mediated room intents', () => {
  beforeEach(() => {
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.setDoc.mockReset();
    firestoreMocks.deleteDoc.mockReset();
    firestoreMocks.getDocs.mockReset();
    firestoreMocks.onSnapshot.mockReset();
    firestoreMocks.query.mockClear();
    firestoreMocks.where.mockClear();
    firestoreMocks.doc.mockClear();
    firestoreMocks.collection.mockClear();
    authMocks.authInstance.currentUser = { uid: 'uid-player-1' };
  });

  it('createLiveRoom writes both root room doc and host player subcollection doc atomically', async () => {
    authMocks.authInstance.currentUser = { uid: 'uid-master' };
    const txSets: Array<{ path: string; data: Record<string, unknown> }> = [];
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, cb) =>
      cb({
        get: async () => ({ exists: () => false, data: () => undefined }),
        set: (ref: { path: string }, data: Record<string, unknown>) => {
          txSets.push({ path: ref.path, data });
        },
        update: vi.fn(),
      }),
    );

    const created = await createLiveRoom({
      hostId: 'master-host',
      trainerName: 'Prof. Oak',
      trainerRank: 'master',
      defenseMode: 'videogame',
    });

    expect(txSets).toHaveLength(2);
    expect(txSets[0].path).toBe(`rooms/${created.roomCode}`);
    expect(txSets[0].data.playerIds).toEqual(['master-host']);
    expect(txSets[1].path).toBe(`rooms/${created.roomCode}/players/master-host`);
    expect(txSets[1].data.playerId).toBe('master-host');
    expect(txSets[1].data.role).toBe('master');
    expect(txSets[1].data.authUid).toBe('uid-master');
  });

  it('joinLiveRoom for non-master writes player doc to UID-bound /rooms/{code}/players/plr_{uid} and only registers playerIds on root room doc', async () => {
    const room = makeRoom();
    authMocks.authInstance.currentUser = { uid: 'uid-player-3' };
    const txUpdate = vi.fn();
    const txSet = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, cb) =>
      cb({
        get: async (ref: { path: string }) => {
          if (ref.path === 'rooms/SUBC-1001') {
            return { exists: () => true, data: () => room };
          }
          return { exists: () => false, data: () => undefined };
        },
        update: txUpdate,
        set: txSet,
      }),
    );

    const res = await joinLiveRoom({
      roomCode: 'SUBC-1001',
      playerId: 'player-3',
      trainerName: 'Brock',
      trainerRank: 'rookie',
    });

    const expectedUidPlayerId = buildUidBoundPlayerId('uid-player-3');
    expect(expectedUidPlayerId).toBe('plr_uid-player-3');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.playerId).toBe(expectedUidPlayerId);
      expect(res.roomDoc.players[expectedUidPlayerId]?.trainerName).toBe('Brock');
      expect(res.roomDoc.playerIds).toEqual([expectedUidPlayerId]);
    }
    expect(txUpdate).toHaveBeenCalledTimes(1);
    const [rootRef, rootPatch] = txUpdate.mock.calls[0] as [
      { path: string },
      Record<string, unknown>,
    ];
    expect(rootRef.path).toBe('rooms/SUBC-1001');
    expect(Object.keys(rootPatch).sort()).toEqual(['playerIds', 'updatedAt']);
    expect(rootPatch.playerIds).toEqual([expectedUidPlayerId]);
    expect(txSet).toHaveBeenCalledTimes(1);
    const [writtenRef, writtenEntry] = txSet.mock.calls[0] as [
      { path: string },
      RoomPlayerEntry,
    ];
    expect(writtenRef.path).toBe(`rooms/SUBC-1001/players/${expectedUidPlayerId}`);
    expect(writtenEntry.role).toBe('player');
    expect(writtenEntry.authUid).toBe('uid-player-3');
    expect(writtenEntry.playerId).toBe(expectedUidPlayerId);
  });

  it('syncPlayerEntry targets /rooms/{code}/players/{id} with unprefixed fields and strips immutable privilege fields', async () => {
    const entry = makeRoom().players['player-1'];
    const prevEntry: RoomPlayerEntry = {
      ...entry,
      trainerName: 'OldAsh',
      money: 400,
    };
    const fields = buildPlayerSyncSubcollectionFields(entry, prevEntry);
    expect(fields.trainerName).toBe('Ash');
    expect(fields.money).toBe(500);
    expect('role' in fields).toBe(false);
    expect('playerId' in fields).toBe(false);
    expect('authUid' in fields).toBe(false);
    expect('joinedAt' in fields).toBe(false);

    firestoreMocks.updateDoc.mockResolvedValueOnce(undefined);
    await syncPlayerEntry('SUBC-1001', entry, { ...entry, trainerName: 'OldAsh' });

    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
    const [ref, payload] = firestoreMocks.updateDoc.mock.calls[0] as [
      { path: string },
      Record<string, unknown>,
    ];
    expect(ref.path).toBe('rooms/SUBC-1001/players/player-1');
    expect(payload.trainerName).toBe('Ash');
    expect('players.player-1.trainerName' in payload).toBe(false);
    expect('role' in payload).toBe(false);
    expect('authUid' in payload).toBe(false);
  });

  it('syncs, sanitizes, and clears openPotionUnits in player sync builders and three-way merge', async () => {
    const baseEntry = makeRoom().players['player-1'];

    // 1. Adding openPotionUnits sanitizes invalid entries and emits in both subcollection and root builders
    const withOpenPotions: RoomPlayerEntry = {
      ...baseEntry,
      inventory: { superpozione: 0, iperpozione: 1 },
      openPotionUnits: {
        superpozione: 2,
        iperpozione: 0,
        badNegative: -3,
      },
      updatedAt: 2000,
      lastPatchId: 'patch-open-1',
    };
    const subAdd = buildPlayerSyncSubcollectionFields(withOpenPotions, baseEntry);
    expect(subAdd.openPotionUnits).toEqual({ superpozione: 2 });
    const rootAdd = buildPlayerSyncFirestoreFields(withOpenPotions, 2000, baseEntry);
    expect(rootAdd['players.player-1.openPotionUnits']).toEqual({ superpozione: 2 });

    // Unchanged openPotionUnits is omitted
    const prevWithOpen: RoomPlayerEntry = {
      ...baseEntry,
      inventory: { superpozione: 0, iperpozione: 1 },
      openPotionUnits: { superpozione: 2 },
      updatedAt: 2000,
      lastPatchId: 'patch-open-1',
    };
    expect(buildPlayerSyncSubcollectionFields(prevWithOpen, prevWithOpen)).toEqual({});

    // 2. Clearing previously non-empty openPotionUnits emits {} in both builders
    const clearedEntry: RoomPlayerEntry = {
      ...baseEntry,
      inventory: { superpozione: 0, iperpozione: 1 },
      updatedAt: 3000,
      lastPatchId: 'patch-clear-1',
    };
    const subClear = buildPlayerSyncSubcollectionFields(clearedEntry, prevWithOpen);
    expect(subClear.openPotionUnits).toEqual({});
    const rootClear = buildPlayerSyncFirestoreFields(clearedEntry, 3000, prevWithOpen);
    expect(rootClear['players.player-1.openPotionUnits']).toEqual({});

    // Absent on both prev and next omits openPotionUnits
    expect(buildPlayerSyncSubcollectionFields(clearedEntry, baseEntry).openPotionUnits).toBeUndefined();

    // 3. Three-way merge preserves non-conflicting remote and local updates per potion key
    const mergedConcurrent = mergePlayerEntryThreeWay(
      { ...baseEntry, openPotionUnits: { superpozione: 2 } },
      { ...baseEntry, openPotionUnits: { superpozione: 1 }, updatedAt: 4000, lastPatchId: 'p-local' },
      {
        ...baseEntry,
        openPotionUnits: { superpozione: 2, iperpozione: 11 },
        updatedAt: 3500,
        lastPatchId: 'p-remote',
      },
    );
    expect(mergedConcurrent.openPotionUnits).toEqual({
      superpozione: 1,
      iperpozione: 11,
    });

    // 4. Three-way merge propagates explicit local clear when remote is untouched
    const mergedCleared = mergePlayerEntryThreeWay(
      { ...baseEntry, openPotionUnits: { superpozione: 2 } },
      { ...baseEntry, updatedAt: 4000, lastPatchId: 'p-local-clear' },
      { ...baseEntry, openPotionUnits: { superpozione: 2 }, updatedAt: 3500, lastPatchId: 'p-remote' },
    );
    expect(mergedCleared.openPotionUnits).toBeUndefined();

    // 5. Three-way merge removes locally cleared key while preserving concurrent remote addition
    const mergedPartialClear = mergePlayerEntryThreeWay(
      { ...baseEntry, openPotionUnits: { superpozione: 2 } },
      { ...baseEntry, updatedAt: 4000, lastPatchId: 'p-local-clear-2' },
      {
        ...baseEntry,
        openPotionUnits: { superpozione: 2, iperpozione: 11 },
        updatedAt: 3500,
        lastPatchId: 'p-remote-2',
      },
    );
    expect(mergedPartialClear.openPotionUnits).toEqual({ iperpozione: 11 });

    // 6. updateOwnPlayerEntryTransaction persists and clears openPotionUnits on existing and new docs
    const txUpdate = vi.fn();
    const txSet = vi.fn();
    const room = makeRoom();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, cb) =>
      cb({
        get: async (ref: { path: string }) => {
          if (ref.path === 'rooms/SUBC-1001') {
            return { exists: () => true, data: () => room };
          }
          return {
            exists: () => true,
            data: () => ({
              ...room.players['player-1'],
              openPotionUnits: { superpozione: 2 },
            }),
          };
        },
        update: txUpdate,
        set: txSet,
      }),
    );

    await updateOwnPlayerEntryTransaction('SUBC-1001', 'player-1', (player) => {
      const nextPlayer: RoomPlayerEntry = {
        ...player,
        updatedAt: 5000,
        lastPatchId: 'tx-clear',
      };
      delete nextPlayer.openPotionUnits;
      return { nextPlayer, result: true };
    });
    expect(txUpdate).toHaveBeenCalledTimes(1);
    const [, updatedFields] = txUpdate.mock.calls[0] as [
      { path: string },
      Record<string, unknown>,
    ];
    expect(updatedFields.openPotionUnits).toEqual({});

    txUpdate.mockClear();
    txSet.mockClear();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, cb) =>
      cb({
        get: async (ref: { path: string }) => {
          if (ref.path === 'rooms/SUBC-1001') {
            return { exists: () => true, data: () => room };
          }
          return { exists: () => false, data: () => undefined };
        },
        update: txUpdate,
        set: txSet,
      }),
    );

    await updateOwnPlayerEntryTransaction('SUBC-1001', 'player-1', (player) => ({
      nextPlayer: {
        ...player,
        openPotionUnits: { superpozione: 2 },
        updatedAt: 5001,
        lastPatchId: 'tx-create',
      },
      result: true,
    }));
    expect(txSet).toHaveBeenCalledTimes(1);
    const [, createdDoc] = txSet.mock.calls[0] as [
      { path: string },
      Record<string, unknown>,
    ];
    expect(createdDoc.openPotionUnits).toEqual({
      superpozione: 2,
    });
  });

  it('subscribeToRoomPlayers normalizes entries and skips dangerous document IDs', () => {
    const received: Array<Record<string, RoomPlayerEntry>> = [];
    firestoreMocks.onSnapshot.mockImplementationOnce(
      (_ref: unknown, _opts: unknown, onNext: (snap: unknown) => void) => {
        onNext({
          docs: [
            {
              id: 'player-1',
              data: () => makeRoom().players['player-1'],
            },
            {
              id: '__proto__',
              data: () => makeRoom().players['player-1'],
            },
            {
              id: 'bad.dotted.key',
              data: () => makeRoom().players['player-2'],
            },
          ],
          metadata: { fromCache: false, hasPendingWrites: false },
        });
        return vi.fn();
      },
    );

    subscribeToRoomPlayers(
      'SUBC-1001',
      (evt) => received.push(evt.players),
      vi.fn(),
    );

    expect(received).toHaveLength(1);
    expect(Object.keys(received[0])).toEqual(['player-1']);
    expect(received[0]['player-1'].trainerName).toBe('Ash');
  });

  it('subscribeToRoomPlayers incrementally updates via docChanges(), normalizing only changed docs and preserving unchanged references', () => {
    const baseRoom = makeRoom();
    const makePlayerData = (idx: number, money: number): RoomPlayerEntry => ({
      ...structuredClone(baseRoom.players['player-1']),
      playerId: `player-${idx}`,
      authUid: `uid-player-${idx}`,
      trainerName: `Trainer ${idx}`,
      money,
      updatedAt: 1000 + idx,
      lastPatchId: `patch-${idx}-${money}`,
    });

    const dataCallCounts: Record<string, number> = {};
    const makeDocSnap = (id: string, entry: RoomPlayerEntry) => ({
      id,
      data: () => {
        dataCallCounts[id] = (dataCallCounts[id] ?? 0) + 1;
        return entry;
      },
    });

    let emitSnapshot: ((snap: unknown) => void) | null = null;
    firestoreMocks.onSnapshot.mockImplementationOnce(
      (_ref: unknown, opts: unknown, onNext: (snap: unknown) => void) => {
        expect(opts).toEqual({ includeMetadataChanges: true });
        emitSnapshot = onNext;
        return vi.fn();
      },
    );

    const events: Array<{
      players: Record<string, RoomPlayerEntry>;
      playerIds: string[];
      fromCache: boolean;
      hasPendingWrites: boolean;
    }> = [];

    subscribeToRoomPlayers(
      'SUBC-1001',
      (evt) => events.push(evt),
      vi.fn(),
    );

    expect(emitSnapshot).not.toBeNull();

    // 1. Initial 6-player snapshot
    const initialDocs = Array.from({ length: 6 }, (_, i) =>
      makeDocSnap(`player-${i + 1}`, makePlayerData(i + 1, 100 * (i + 1))),
    );
    emitSnapshot!({
      docs: initialDocs,
      docChanges: () => initialDocs.map((doc) => ({ type: 'added', doc })),
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    expect(events).toHaveLength(1);
    expect(events[0]!.playerIds).toHaveLength(6);
    for (let i = 1; i <= 6; i += 1) {
      expect(dataCallCounts[`player-${i}`]).toBe(1);
    }

    // 2. Modify only player-3: only player-3's doc.data() is read & re-normalized
    const updatedP3Doc = makeDocSnap('player-3', makePlayerData(3, 999));
    emitSnapshot!({
      docs: initialDocs.map((d) => (d.id === 'player-3' ? updatedP3Doc : d)),
      docChanges: () => [{ type: 'modified', doc: updatedP3Doc }],
      metadata: { fromCache: false, hasPendingWrites: true },
    });

    expect(events).toHaveLength(2);
    expect(events[1]!.hasPendingWrites).toBe(true);
    expect(events[1]!.players['player-3']!.money).toBe(999);
    expect(events[1]!.players['player-3']).not.toBe(events[0]!.players['player-3']);
    for (const unchangedId of ['player-1', 'player-2', 'player-4', 'player-5', 'player-6']) {
      expect(events[1]!.players[unchangedId]).toBe(events[0]!.players[unchangedId]);
      expect(dataCallCounts[unchangedId]).toBe(1);
    }
    expect(dataCallCounts['player-3']).toBe(2);

    // 3. Metadata-only server ack echo (empty docChanges): zero doc reads, exact refs preserved
    emitSnapshot!({
      docs: initialDocs.map((d) => (d.id === 'player-3' ? updatedP3Doc : d)),
      docChanges: () => [],
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    expect(events).toHaveLength(3);
    expect(events[2]!.hasPendingWrites).toBe(false);
    expect(events[2]!.fromCache).toBe(false);
    expect(events[2]!.players).toBe(events[1]!.players);
    expect(events[2]!.playerIds).toBe(events[1]!.playerIds);
    expect(dataCallCounts['player-3']).toBe(2);

    // 4. Remove player-6: only player-6 is deleted, remaining 5 keep exact references
    emitSnapshot!({
      docs: initialDocs.slice(0, 5),
      docChanges: () => [{ type: 'removed', doc: initialDocs[5] }],
      metadata: { fromCache: false, hasPendingWrites: false },
    });

    expect(events).toHaveLength(4);
    expect(events[3]!.playerIds).toHaveLength(5);
    expect(events[3]!.players['player-6']).toBeUndefined();
    for (const keptId of ['player-1', 'player-2', 'player-3', 'player-4', 'player-5']) {
      expect(events[3]!.players[keptId]).toBe(events[1]!.players[keptId]);
    }
  });

  it('migrateLegacyRoomPlayersToSubcollection migrates only missing players without overwriting existing subcollection docs', async () => {
    const room = makeRoom();
    const writtenPaths: string[] = [];
    firestoreMocks.runTransaction.mockImplementation(async (_db, cb) =>
      cb({
        get: async (ref: { path: string }) => ({
          exists: () => ref.path.endsWith('/player-1'),
          data: () => undefined,
        }),
        set: (ref: { path: string }) => {
          writtenPaths.push(ref.path);
        },
        update: vi.fn(),
      }),
    );

    await migrateLegacyRoomPlayersToSubcollection(
      'SUBC-1001',
      room.players,
      new Set(['master-host', 'player-1']),
    );

    expect(writtenPaths).toEqual(['rooms/SUBC-1001/players/player-2']);
  });

  it('migrateLegacyRoomPlayersToSubcollection runs transactions concurrently with concurrency cap 5, preserves idempotency, and returns deterministic input order', async () => {
    const legacyPlayers: Record<string, RoomPlayerEntry> = {};
    const playerIds = Array.from({ length: 8 }, (_, idx) => `player-${idx + 1}`);
    for (const pid of playerIds) {
      legacyPlayers[pid] = {
        playerId: pid,
        authUid: `uid-${pid}`,
        trainerName: `Trainer ${pid}`,
        trainerRank: 'rookie',
        role: 'player',
        team: [makePokemon(`${pid}-mon`, `Mon ${pid}`)],
        pcBox: [],
        inventory: {},
        money: 100,
        joinedAt: 1000,
        updatedAt: 1000,
        lastPatchId: `init-${pid}`,
      };
    }

    let inFlight = 0;
    let peakInFlight = 0;
    const writtenIds: string[] = [];
    const rootIndexUpdates: Array<Record<string, unknown>> = [];
    const deferredById = new Map<string, () => void>();

    firestoreMocks.runTransaction.mockImplementation(async (_db, cb) => {
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      try {
        return await cb({
          get: async (ref: { path: string }) => {
            if (ref.path === 'rooms/SUBC-1001') {
              return {
                exists: () => true,
                data: () => ({ playerIds: ['player-3'] }),
              };
            }
            const pid = ref.path.split('/').pop() ?? '';
            await new Promise<void>((resolve) => {
              deferredById.set(pid, resolve);
            });
            // Simulate player-3 already existing in subcollection for idempotency check
            if (pid === 'player-3') {
              return {
                exists: () => true,
                data: () => legacyPlayers['player-3'],
              };
            }
            return {
              exists: () => false,
              data: () => undefined,
            };
          },
          set: (ref: { path: string }) => {
            writtenIds.push(ref.path.split('/').pop() ?? '');
          },
          update: (ref: { path: string }, data: Record<string, unknown>) => {
            if (ref.path === 'rooms/SUBC-1001') {
              rootIndexUpdates.push(data);
            }
          },
        });
      } finally {
        inFlight -= 1;
      }
    });

    const migrationPromise = migrateLegacyRoomPlayersToSubcollection(
      'SUBC-1001',
      legacyPlayers,
      new Set<string>(),
    );

    // Wait a tick for the initial bounded batch of 5 workers to start
    await Promise.resolve();
    await Promise.resolve();
    expect(inFlight).toBe(5);
    expect(peakInFlight).toBe(5);
    expect(Array.from(deferredById.keys())).toEqual([
      'player-1',
      'player-2',
      'player-3',
      'player-4',
      'player-5',
    ]);

    // Resolve in reverse order to verify deterministic input-order return values
    for (const pid of ['player-5', 'player-4', 'player-3', 'player-2', 'player-1']) {
      deferredById.get(pid)?.();
      await Promise.resolve();
      await Promise.resolve();
    }

    // Remaining 3 players should now be started without exceeding cap 5
    await new Promise((r) => setTimeout(r, 0));
    expect(peakInFlight).toBe(5);
    for (const pid of ['player-8', 'player-7', 'player-6']) {
      deferredById.get(pid)?.();
      await Promise.resolve();
      await Promise.resolve();
    }

    const migrated = await migrationPromise;
    expect(peakInFlight).toBe(5);
    // 8 per-player migration transactions + 1 root playerIds index sync transaction
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(9);
    expect(rootIndexUpdates).toHaveLength(1);
    expect(rootIndexUpdates[0].playerIds).toEqual([
      'player-3',
      'player-1',
      'player-2',
      'player-4',
      'player-5',
      'player-6',
      'player-7',
      'player-8',
    ]);
    // player-3 existed so it must not be written or returned; others returned in input order
    expect(writtenIds).not.toContain('player-3');
    expect(writtenIds).toHaveLength(7);
    expect(migrated).toEqual([
      'player-1',
      'player-2',
      'player-4',
      'player-5',
      'player-6',
      'player-7',
      'player-8',
    ]);
  });

  it('submitRoomIntent requires auth and writes a pending intent via setDoc without runTransaction', async () => {
    authMocks.authInstance.currentUser = null;
    const unauth = await submitRoomIntent('SUBC-1001', {
      kind: 'map_ping',
      playerId: 'player-1',
      payload: { mapId: 'map-1', x: 2, y: 3, label: 'Ash', color: '#fff' },
    });
    expect(unauth.ok).toBe(false);
    expect(firestoreMocks.setDoc).not.toHaveBeenCalled();
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

    authMocks.authInstance.currentUser = { uid: 'uid-player-1' };
    firestoreMocks.setDoc.mockResolvedValueOnce(undefined);

    const res = await submitRoomIntent('SUBC-1001', {
      kind: 'map_ping',
      playerId: 'player-1',
      payload: { mapId: 'map-1', x: 2, y: 3, label: 'Ash', color: '#fff' },
    });

    expect(res.ok).toBe(true);
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);
    const [ref, docData] = firestoreMocks.setDoc.mock.calls[0] as [
      { path: string },
      RoomIntentDocument,
    ];
    expect(ref.path).toMatch(/^rooms\/SUBC-1001\/intents\//);
    expect(docData.status).toBe('pending');
    expect(docData.authUid).toBe('uid-player-1');
    expect(docData.playerId).toBe('player-1');
    expect(docData.kind).toBe('map_ping');
  });

  it('validateAndApplyRoomIntent rejects forged authUid, host impersonation, cross-player map token moves, forged transfers, and forged claims and deletes rejected intents', async () => {
    const room = makeRoom();
    const deletedIntentPaths: string[] = [];

    const runIntent = async (intent: RoomIntentDocument) => {
      deletedIntentPaths.length = 0;
      firestoreMocks.updateDoc.mockClear();
      const rootUpdates: Array<Record<string, unknown>> = [];
      firestoreMocks.runTransaction.mockImplementation(async (_db, cb) =>
        cb({
          get: async (ref: { path: string }) => {
            if (ref.path === 'rooms/SUBC-1001') {
              return { exists: () => true, data: () => structuredClone(room) };
            }
            if (ref.path === `rooms/SUBC-1001/players/${intent.playerId}`) {
              const p = room.players[intent.playerId];
              return { exists: () => Boolean(p), data: () => structuredClone(p) };
            }
            if (ref.path === `rooms/SUBC-1001/intents/${intent.id}`) {
              return { exists: () => true, data: () => structuredClone(intent) };
            }
            return { exists: () => false, data: () => undefined };
          },
          update: (_ref: { path: string }, fields: Record<string, unknown>) => {
            rootUpdates.push(fields);
          },
          delete: (ref: { path: string }) => {
            deletedIntentPaths.push(ref.path);
          },
          set: vi.fn(),
        }),
      );
      firestoreMocks.deleteDoc.mockImplementation(async (ref: { path: string }) => {
        deletedIntentPaths.push(ref.path);
      });
      const outcome = await validateAndApplyRoomIntent(
        'SUBC-1001',
        intent,
        structuredClone(room),
      );
      return {
        outcome,
        rootUpdates,
        deletedIntentPaths: [...deletedIntentPaths],
      };
    };

    // 1. Forged authUid
    const forgedAuth = await runIntent({
      id: 'int-1',
      kind: 'map_ping',
      playerId: 'player-1',
      authUid: 'uid-attacker',
      status: 'pending',
      createdAt: 2000,
      payload: { mapId: 'map-1', x: 1, y: 1, label: 'Ash', color: '#fff' },
    });
    expect(forgedAuth.outcome.ok).toBe(false);
    expect(forgedAuth.rootUpdates).toHaveLength(0);
    expect(forgedAuth.deletedIntentPaths).toEqual(['rooms/SUBC-1001/intents/int-1']);
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();

    // 2. Host impersonation
    const hostImp = await runIntent({
      id: 'int-2',
      kind: 'map_ping',
      playerId: 'master-host',
      authUid: 'uid-master',
      status: 'pending',
      createdAt: 2000,
      payload: { mapId: 'map-1', x: 1, y: 1, label: 'Oak', color: '#fff' },
    });
    expect(hostImp.outcome.ok).toBe(false);
    expect(hostImp.rootUpdates).toHaveLength(0);
    expect(hostImp.deletedIntentPaths).toEqual(['rooms/SUBC-1001/intents/int-2']);

    // 3. Cross-player map token tampering (player-1 tries to move player-2's token)
    const stolenToken = await runIntent({
      id: 'int-3',
      kind: 'map_token_patch',
      playerId: 'player-1',
      authUid: 'uid-player-1',
      status: 'pending',
      createdAt: 2000,
      payload: {
        mapId: 'map-1',
        tokenId: 'tok-p2',
        tokenPatch: {
          name: 'Hacked',
          x: 9,
          y: 9,
          color: '#000',
        },
      },
    });
    expect(stolenToken.outcome.ok).toBe(false);
    expect(stolenToken.rootUpdates).toHaveLength(0);
    expect(stolenToken.deletedIntentPaths).toEqual(['rooms/SUBC-1001/intents/int-3']);

    // 4. Forged transfer_money (player-1 tries to steal money from player-2)
    const stolenMoney = await runIntent({
      id: 'int-4',
      kind: 'transfer_money',
      playerId: 'player-1',
      authUid: 'uid-player-1',
      status: 'pending',
      createdAt: 2000,
      payload: {
        fromPlayerId: 'player-2',
        toPlayerId: 'player-1',
        amount: 200,
      },
    });
    expect(stolenMoney.outcome.ok).toBe(false);
    expect(stolenMoney.rootUpdates).toHaveLength(0);
    expect(stolenMoney.deletedIntentPaths).toEqual(['rooms/SUBC-1001/intents/int-4']);

    // 5. Forged extended_check_contribution (player-1 impersonating player-2)
    const forgedEc = await runIntent({
      id: 'int-5',
      kind: 'extended_check_contribution',
      playerId: 'player-1',
      authUid: 'uid-player-1',
      status: 'pending',
      createdAt: 2000,
      payload: {
        contribution: {
          playerId: 'player-2',
          playerName: 'Misty',
          actorName: 'Misty',
          diceRolled: 4,
          successes: 3,
        },
      },
    });
    expect(forgedEc.outcome.ok).toBe(false);
    expect(forgedEc.rootUpdates).toHaveLength(0);
    expect(forgedEc.deletedIntentPaths).toEqual(['rooms/SUBC-1001/intents/int-5']);

    // 6. Forged claim_captured_wild (player-1 claiming for player-2)
    const forgedClaim = await runIntent({
      id: 'int-6',
      kind: 'claim_captured_wild',
      playerId: 'player-1',
      authUid: 'uid-player-1',
      status: 'pending',
      createdAt: 2000,
      payload: {
        wildInstanceId: 'wild-1',
        claimerPlayerId: 'player-2',
        pokemon: makePokemon('wild-1', 'Pidgey'),
      },
    });
    expect(forgedClaim.outcome.ok).toBe(false);
    expect(forgedClaim.rootUpdates).toHaveLength(0);
    expect(forgedClaim.deletedIntentPaths).toEqual(['rooms/SUBC-1001/intents/int-6']);

    // 7. Forged arena_set_attacker (player-1 trying to switch player-2's Pokémon)
    const forgedSwitch = await runIntent({
      id: 'int-7',
      kind: 'arena_set_attacker',
      playerId: 'player-1',
      authUid: 'uid-player-1',
      status: 'pending',
      createdAt: 2000,
      payload: { refId: 'player-2:p2-mon-a' },
    });
    expect(forgedSwitch.outcome.ok).toBe(false);
    expect(forgedSwitch.rootUpdates).toHaveLength(0);
    expect(forgedSwitch.deletedIntentPaths).toEqual(['rooms/SUBC-1001/intents/int-7']);
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
  });

  it('validateAndApplyRoomIntent applies valid own map_token_patch, map_ping, master_request_complete, and transfer_money atomically in one transaction', async () => {
    const room = makeRoom();
    const rootUpdates: Array<Record<string, unknown>> = [];
    const txDeletedPaths: string[] = [];

    firestoreMocks.runTransaction.mockImplementation(async (_db, cb) =>
      cb({
        get: async (ref: { path: string }) => {
          if (ref.path === 'rooms/SUBC-1001') {
            return { exists: () => true, data: () => structuredClone(room) };
          }
          if (ref.path === 'rooms/SUBC-1001/players/player-1') {
            return {
              exists: () => true,
              data: () => structuredClone(room.players['player-1']),
            };
          }
          if (ref.path.startsWith('rooms/SUBC-1001/intents/')) {
            return { exists: () => true, data: () => ({ status: 'pending' }) };
          }
          return { exists: () => false, data: () => undefined };
        },
        update: (_ref: unknown, fields: Record<string, unknown>) => {
          rootUpdates.push(fields);
        },
        delete: (ref: { path: string }) => {
          txDeletedPaths.push(ref.path);
        },
        set: vi.fn(),
      }),
    );

    // 1. Valid own token move
    const moveRes = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'ok-1',
        kind: 'map_token_patch',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 2000,
        payload: {
          mapId: 'map-1',
          tokenId: 'tok-p1',
          tokenPatch: {
            x: 3,
            y: 2,
          },
        },
      },
      structuredClone(room),
    );
    expect(moveRes.ok).toBe(true);
    expect(txDeletedPaths.at(-1)).toBe('rooms/SUBC-1001/intents/ok-1');
    const updatedMapState = rootUpdates.at(-1)?.mapState as RoomMapState;
    expect(updatedMapState.maps[0].fogCells).toEqual(['1_1']);
    expect(
      updatedMapState.maps[0].tokens.find((t) => t.id === 'tok-p1'),
    ).toMatchObject({ x: 3, y: 2 });

    // 2. Valid map_ping
    const pingRes = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'ok-2',
        kind: 'map_ping',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 2001,
        payload: {
          ping: {
            id: 'ping-1',
            mapId: 'map-1',
            x: 5,
            y: 6,
            byName: 'Ash',
            color: '#D99B26',
            createdAt: 2001,
          },
        },
      },
      structuredClone(room),
    );
    expect(pingRes.ok).toBe(true);
    expect(txDeletedPaths.at(-1)).toBe('rooms/SUBC-1001/intents/ok-2');

    // 3. Valid transfer_money from player-1 to player-2
    const transferRes = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'ok-3',
        kind: 'transfer_money',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 2002,
        payload: {
          fromPlayerId: 'player-1',
          toPlayerId: 'player-2',
          amount: 100,
        },
      },
      structuredClone(room),
    );
    expect(transferRes.ok).toBe(true);
    expect(txDeletedPaths.at(-1)).toBe('rooms/SUBC-1001/intents/ok-3');
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
  });

  it('executeRoomMapActionTransaction enforces actor role/ownership and validateAndApplyRoomIntent handles map_token_upsert and map_token_remove', async () => {
    const room = makeRoom();
    const txUpdate = vi.fn();
    const txDelete = vi.fn();
    firestoreMocks.runTransaction.mockImplementation(async (_db, cb) =>
      cb({
        get: async (ref: { path: string }) => {
          if (ref.path === 'rooms/SUBC-1001') {
            return { exists: () => true, data: () => structuredClone(room) };
          }
          if (ref.path.startsWith('rooms/SUBC-1001/intents/')) {
            return { exists: () => true, data: () => ({ status: 'pending' }) };
          }
          return { exists: () => false, data: () => undefined };
        },
        update: txUpdate,
        delete: txDelete,
        set: vi.fn(),
      }),
    );
    firestoreMocks.deleteDoc.mockResolvedValue(undefined);

    // Non-Master cannot clear fog via executeRoomMapActionTransaction (0 Firestore writes)
    await expect(
      executeRoomMapActionTransaction(
        'SUBC-1001',
        { kind: 'set_fog_cells', mapId: 'map-1', fogCells: [], fogEnabled: false },
        { role: 'player', playerId: 'player-2' },
      ),
    ).rejects.toThrow(MapAuthorizationError);
    expect(txUpdate).not.toHaveBeenCalled();

    // Non-Master player-2 cannot delete player-1's token (0 Firestore writes)
    await expect(
      executeRoomMapActionTransaction(
        'SUBC-1001',
        { kind: 'remove_token', mapId: 'map-1', tokenId: 'tok-p1' },
        { role: 'player', playerId: 'player-2' },
      ),
    ).rejects.toThrow(MapAuthorizationError);
    expect(txUpdate).not.toHaveBeenCalled();

    // Forged map_token_remove intent by player-2 for player-1's token is rejected and deleted
    const forgedRemove = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'bad-rm-1',
        kind: 'map_token_remove',
        playerId: 'player-2',
        authUid: 'uid-player-2',
        status: 'pending',
        createdAt: 2010,
        payload: { mapId: 'map-1', tokenId: 'tok-p1' },
      },
      structuredClone(room),
    );
    expect(forgedRemove.ok).toBe(false);
    expect(txUpdate).not.toHaveBeenCalled();
    expect(firestoreMocks.deleteDoc).toHaveBeenCalledWith({
      type: 'document',
      path: 'rooms/SUBC-1001/intents/bad-rm-1',
    });

    // Valid map_token_upsert intent by player-1 for own new token succeeds atomically
    const ownUpsert = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'ok-upsert-1',
        kind: 'map_token_upsert',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 2011,
        payload: {
          mapId: 'map-1',
          token: {
            id: 'tok-p1-new',
            kind: 'pokemon',
            name: 'Charizard',
            affiliation: 'ally',
            ownerPlayerId: 'player-1',
            x: 25,
            y: 35,
            size: 1,
            currentHp: 8,
            maxHp: 8,
            movementCells: 4,
            initiative: 12,
            statuses: [],
          },
        },
      },
      structuredClone(room),
    );
    expect(ownUpsert.ok).toBe(true);
    expect(txUpdate).toHaveBeenCalledTimes(1);
    expect(txDelete).toHaveBeenCalledWith({
      type: 'document',
      path: 'rooms/SUBC-1001/intents/ok-upsert-1',
    });

    // Valid map_token_remove intent by player-1 for own token succeeds atomically
    const ownRemove = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'ok-rm-1',
        kind: 'map_token_remove',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 2012,
        payload: { mapId: 'map-1', tokenId: 'tok-p1' },
      },
      structuredClone(room),
    );
    expect(ownRemove.ok).toBe(true);
    expect(txUpdate).toHaveBeenCalledTimes(2);
    expect(txDelete).toHaveBeenCalledWith({
      type: 'document',
      path: 'rooms/SUBC-1001/intents/ok-rm-1',
    });
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
  });

  it('validateAndApplyRoomIntent rejects Master-only token escalations and unowned entity links on map_token_patch and map_token_upsert', async () => {
    const room = makeRoom();
    const txUpdate = vi.fn();
    const txDelete = vi.fn();

    firestoreMocks.runTransaction.mockImplementation(async (_db, cb) =>
      cb({
        get: async (ref: { path: string }) => {
          if (ref.path === 'rooms/SUBC-1001') {
            return { exists: () => true, data: () => structuredClone(room) };
          }
          if (ref.path === 'rooms/SUBC-1001/players/player-1') {
            return {
              exists: () => true,
              data: () => structuredClone(room.players['player-1']),
            };
          }
          if (ref.path.startsWith('rooms/SUBC-1001/intents/')) {
            return { exists: () => true, data: () => ({ status: 'pending' }) };
          }
          return { exists: () => false, data: () => undefined };
        },
        update: txUpdate,
        delete: txDelete,
        set: vi.fn(),
      }),
    );
    firestoreMocks.deleteDoc.mockResolvedValue(undefined);

    // Combined privilege escalation payload on map_token_patch must be rejected with 0 room updates
    const combinedEscalation = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'intent-esc-1',
        kind: 'map_token_patch',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 2000,
        payload: {
          mapId: 'map-1',
          tokenId: 'tok-p1',
          tokenPatch: {
            kind: 'npc',
            affiliation: 'enemy',
            linkedNpcId: 'npc_boss_1',
            linkedTrainerPlayerId: 'player-2',
          },
        },
      },
      structuredClone(room),
    );
    expect(combinedEscalation.ok).toBe(false);
    expect(txUpdate).not.toHaveBeenCalled();

    // Individual forbidden patches on map_token_patch must each be rejected
    const forbiddenPatches: Array<Record<string, unknown>> = [
      { kind: 'npc' },
      { kind: 'marker' },
      { affiliation: 'enemy' },
      { affiliation: 'npc' },
      { linkedNpcId: 'npc_boss_1' },
      { linkedTrainerPlayerId: 'player-2' },
      { linkedTrainerPlayerId: 'local' },
      { linkedPokemonRefId: 'wild:boss_1' },
      { linkedPokemonRefId: 'npc:npc_1:mon_1' },
      { linkedPokemonRefId: 'player-2:p2-mon-a' },
      { linkedPokemonRefId: 'local:p1-mon-a' },
      { linkedPokemonRefId: 'player-1:nonexistent' },
      { linkedPokemonRefId: 'p2-mon-a' },
    ];

    for (let i = 0; i < forbiddenPatches.length; i += 1) {
      const res = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: `intent-patch-bad-${i}`,
          kind: 'map_token_patch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2001 + i,
          payload: {
            mapId: 'map-1',
            tokenId: 'tok-p1',
            tokenPatch: forbiddenPatches[i],
          },
        },
        structuredClone(room),
      );
      expect(res.ok).toBe(false);
    }
    expect(txUpdate).not.toHaveBeenCalled();

    // Forbidden links and escalations on map_token_upsert (both new and existing token) must be rejected
    const baseOwnToken: MapToken = {
      id: 'tok-p1-upsert-test',
      kind: 'pokemon',
      name: 'Sparky',
      affiliation: 'ally',
      ownerPlayerId: 'player-1',
      x: 20,
      y: 20,
      size: 1,
      currentHp: 10,
      maxHp: 10,
      movementCells: 4,
      initiative: 5,
      statuses: [],
    };
    for (let i = 0; i < forbiddenPatches.length; i += 1) {
      const res = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: `intent-upsert-bad-${i}`,
          kind: 'map_token_upsert',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2100 + i,
          payload: {
            mapId: 'map-1',
            token: {
              ...baseOwnToken,
              ...forbiddenPatches[i],
            },
          },
        },
        structuredClone(room),
      );
      expect(res.ok).toBe(false);
    }
    expect(txUpdate).not.toHaveBeenCalled();

    // Legitimate own trainer and own team Pokemon links succeed on both map_token_patch and map_token_upsert
    const validPatch = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'intent-patch-ok-links',
        kind: 'map_token_patch',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 2200,
        payload: {
          mapId: 'map-1',
          tokenId: 'tok-p1',
          tokenPatch: {
            linkedTrainerPlayerId: 'player-1',
            linkedPokemonRefId: 'player-1:p1-mon-a',
          },
        },
      },
      structuredClone(room),
    );
    expect(validPatch.ok).toBe(true);
    expect(txUpdate).toHaveBeenCalledTimes(1);

    const validUpsert = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'intent-upsert-ok-links',
        kind: 'map_token_upsert',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 2201,
        payload: {
          mapId: 'map-1',
          token: {
            ...baseOwnToken,
            linkedTrainerPlayerId: 'player-1',
            linkedPokemonRefId: 'player-1:p1-mon-a',
          },
        },
      },
      structuredClone(room),
    );
    expect(validUpsert.ok).toBe(true);
    expect(txUpdate).toHaveBeenCalledTimes(2);
  });

  it('benchmark: filters 500 historical intents server-side, submits with setDoc, and drains 10 pending intents atomically with 0 leftover docs', async () => {
    const room = makeRoom();
    const intentStore = new Map<string, RoomIntentDocument>();

    // Seed 500 already-processed historical intents + 10 pending intents (out of order)
    for (let i = 0; i < 500; i += 1) {
      const id = `hist-${i}`;
      intentStore.set(`rooms/SUBC-1001/intents/${id}`, {
        id,
        kind: 'arena_append_log',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: i % 2 === 0 ? 'applied' : 'rejected',
        payload: { kind: 'info', text: `Historic ${i}` },
        createdAt: 1000 + i,
      });
    }
    for (let i = 9; i >= 0; i -= 1) {
      const id = `pend-${i}`;
      intentStore.set(`rooms/SUBC-1001/intents/${id}`, {
        id,
        kind: 'arena_append_log',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        payload: { kind: 'info', text: `Pending action ${i}` },
        createdAt: 5000 + i,
      });
    }

    let listenerDocsScanned = 0;
    let receivedPending: RoomIntentDocument[] = [];
    firestoreMocks.onSnapshot.mockImplementationOnce(
      (
        target: {
          type: string;
          constraints?: Array<{ type: string; field: string; op: string; value: unknown }>;
        },
        onNext: (snap: {
          docs: Array<{ id: string; data: () => RoomIntentDocument }>;
        }) => void,
      ) => {
        // Server-side query evaluation: apply where constraints before delivering snapshot
        const matchingDocs = Array.from(intentStore.values()).filter((docData) => {
          if (target.type !== 'query' || !target.constraints) return true;
          return target.constraints.every((c) => {
            if (c.type === 'where' && c.op === '==') {
              return (docData as unknown as Record<string, unknown>)[c.field] === c.value;
            }
            return true;
          });
        });
        listenerDocsScanned = matchingDocs.length;
        onNext({
          docs: matchingDocs.map((d) => ({ id: d.id, data: () => d })),
        });
        return vi.fn();
      },
    );

    const unsub = subscribeToRoomIntents(
      'SUBC-1001',
      (intents) => {
        receivedPending = intents;
      },
      vi.fn(),
    );
    unsub();

    // Only K=10 pending docs scanned on listener connect, delivered in ascending createdAt order
    expect(listenerDocsScanned).toBe(10);
    expect(receivedPending).toHaveLength(10);
    expect(receivedPending.map((d) => d.id)).toEqual(
      Array.from({ length: 10 }, (_, i) => `pend-${i}`),
    );

    // Submit 1 new intent via setDoc (0 runTransaction calls)
    firestoreMocks.setDoc.mockResolvedValueOnce(undefined);
    const submitRes = await submitRoomIntent('SUBC-1001', {
      kind: 'arena_append_log',
      playerId: 'player-1',
      payload: { kind: 'info', text: 'New action' },
    });
    expect(submitRes.ok).toBe(true);
    expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);
    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(0);

    // Drain all 10 pending intents atomically (10 runTransaction calls, 0 updateDoc, 0 deleteDoc)
    firestoreMocks.runTransaction.mockImplementation(async (_db, cb) =>
      cb({
        get: async (ref: { path: string }) => {
          if (ref.path === 'rooms/SUBC-1001') {
            return { exists: () => true, data: () => structuredClone(room) };
          }
          if (intentStore.has(ref.path)) {
            return {
              exists: () => true,
              data: () => structuredClone(intentStore.get(ref.path)),
            };
          }
          return { exists: () => false, data: () => undefined };
        },
        update: vi.fn(),
        delete: (ref: { path: string }) => {
          intentStore.delete(ref.path);
        },
        set: vi.fn(),
      }),
    );

    for (const intent of receivedPending) {
      const outcome = await validateAndApplyRoomIntent(
        'SUBC-1001',
        intent,
        structuredClone(room),
      );
      expect(outcome.ok).toBe(true);
    }

    expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(10);
    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(0);
    expect(firestoreMocks.deleteDoc).toHaveBeenCalledTimes(0);
    const remainingPending = Array.from(intentStore.values()).filter(
      (d) => d.status === 'pending',
    );
    expect(remainingPending).toHaveLength(0);
  });

  it('regression guard: subscribeToRoomIntents requires server-side pending filter without includeMetadataChanges and applied intents issue no second write', async () => {
    const room = makeRoom();
    firestoreMocks.onSnapshot.mockReturnValueOnce(vi.fn());

    subscribeToRoomIntents('SUBC-1001', vi.fn(), vi.fn());

    expect(firestoreMocks.where).toHaveBeenCalledWith('status', '==', 'pending');
    expect(firestoreMocks.limit).toHaveBeenCalledWith(50);
    expect(firestoreMocks.query).toHaveBeenCalledTimes(1);
    expect(firestoreMocks.onSnapshot).toHaveBeenCalledTimes(1);
    const [targetArg, secondArg, thirdArg] = firestoreMocks.onSnapshot.mock.calls[0];
    expect(targetArg).toMatchObject({
      type: 'query',
      constraints: [
        { type: 'where', field: 'status', op: '==', value: 'pending' },
        { type: 'limit', count: 50 },
      ],
    });
    // Second argument must be the snapshot callback (not { includeMetadataChanges: true })
    expect(typeof secondArg).toBe('function');
    expect(typeof thirdArg).toBe('function');

    const txDelete = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, cb) =>
      cb({
        get: async (ref: { path?: string }) => {
          if (ref?.path?.includes('/intents/')) {
            return { exists: () => true, data: () => ({ status: 'pending' }) };
          }
          return { exists: () => true, data: () => structuredClone(room) };
        },
        update: vi.fn(),
        delete: txDelete,
        set: vi.fn(),
      }),
    );

    const res = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'guard-1',
        kind: 'arena_append_log',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 9000,
        payload: { kind: 'info', text: 'Atomic check' },
      },
      structuredClone(room),
    );
    expect(res.ok).toBe(true);
    expect(txDelete).toHaveBeenCalledTimes(1);
    expect(txDelete).toHaveBeenCalledWith({
      type: 'document',
      path: 'rooms/SUBC-1001/intents/guard-1',
    });
    expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
  });

  it('firestore.rules strictly isolates root updates to Master (plus narrow playerIds self-registration) and guards players/intents subcollections', () => {
    // Root update must allow Master or narrow non-master playerIds/updatedAt self-registration only
    const rootRoomBlock = firestoreRulesText.split('match /players/{playerId}')[0];
    expect(rootRoomBlock).toContain('isRoomMaster()');
    expect(rootRoomBlock).toContain('|| isPlayerSelfRegisteringPlayerId();');
    expect(rootRoomBlock).toContain(
      "affectedKeys().hasOnly(['playerIds', 'updatedAt'])",
    );
    // Players & intents subcollections must exist with UID checks
    expect(firestoreRulesText).toContain('match /players/{playerId}');
    expect(firestoreRulesText).toContain('match /intents/{intentId}');
    expect(firestoreRulesText).toContain('allow read, write: if false;');
  });

  it('updateOwnPlayerEntryTransaction uses tx.update when subcollection doc exists and does not call tx.set', async () => {
    const room = makeRoom();
    const txUpdate = vi.fn();
    const txSet = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, cb) =>
      cb({
        get: async (ref: { path: string }) => {
          if (ref.path === 'rooms/SUBC-1001') {
            return { exists: () => true, data: () => structuredClone(room) };
          }
          if (ref.path === 'rooms/SUBC-1001/players/player-1') {
            return {
              exists: () => true,
              data: () => structuredClone(room.players['player-1']),
            };
          }
          return { exists: () => false, data: () => undefined };
        },
        update: txUpdate,
        set: txSet,
      }),
    );

    const updatedPlayer: RoomPlayerEntry = {
      ...room.players['player-1'],
      money: 650,
      updatedAt: 2500,
      lastPatchId: 'p1-patch-update',
    };

    let subSnapshot: RoomPlayerEntry | null = null;
    const result = await updateOwnPlayerEntryTransaction(
      'SUBC-1001',
      'player-1',
      (player) => {
        subSnapshot = player;
        return {
          nextPlayer: updatedPlayer,
          result: { updated: true },
        };
      },
    );

    expect(result).toEqual({ updated: true });
    expect(txSet).not.toHaveBeenCalled();
    expect(txUpdate).toHaveBeenCalledTimes(1);
    expect(txUpdate).toHaveBeenCalledWith(
      { type: 'document', path: 'rooms/SUBC-1001/players/player-1' },
      buildPlayerSyncSubcollectionFields(updatedPlayer, subSnapshot),
    );
  });

  it('updateOwnPlayerEntryTransaction falls back to tx.set with normalized entry when subcollection doc is missing on a legacy room', async () => {
    const room = makeRoom();
    const txUpdate = vi.fn();
    const txSet = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, cb) =>
      cb({
        get: async (ref: { path: string }) => {
          if (ref.path === 'rooms/SUBC-1001') {
            return { exists: () => true, data: () => structuredClone(room) };
          }
          return { exists: () => false, data: () => undefined };
        },
        update: txUpdate,
        set: txSet,
      }),
    );

    const result = await updateOwnPlayerEntryTransaction(
      'SUBC-1001',
      'player-1',
      (player) => ({
        nextPlayer: {
          ...player,
          money: 777,
          updatedAt: 2600,
          lastPatchId: 'p1-legacy-set',
          trainerSheet: undefined,
        },
        result: 'migrated',
      }),
    );

    expect(result).toBe('migrated');
    expect(txUpdate).not.toHaveBeenCalled();
    expect(txSet).toHaveBeenCalledTimes(1);
    const [writtenRef, writtenData] = txSet.mock.calls[0] as [
      { path: string },
      Record<string, unknown>,
    ];
    expect(writtenRef.path).toBe('rooms/SUBC-1001/players/player-1');
    expect(writtenData.playerId).toBe('player-1');
    expect(writtenData.authUid).toBe('uid-player-1');
    expect(writtenData.role).toBe('player');
    expect(writtenData.money).toBe(777);
    expect(Object.values(writtenData)).not.toContain(undefined);
  });

  it('updateOwnPlayerEntryTransaction rejects image budget increases past MAX_ROOM_IMAGES_BYTES and allows non-increasing updates in already-over-budget rooms', async () => {
    const oversizedAvatar = `data:image/png;base64,${'A'.repeat(600_000)}`;

    // 1. Growing past MAX_ROOM_IMAGES_BYTES throws RoomImageBudgetLimitError with zero writes
    const cleanRoom = makeRoom();
    const txUpdateReject = vi.fn();
    const txSetReject = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, cb) =>
      cb({
        get: async (ref: { path: string }) => {
          if (ref.path === 'rooms/SUBC-1001') {
            return { exists: () => true, data: () => structuredClone(cleanRoom) };
          }
          if (ref.path === 'rooms/SUBC-1001/players/player-1') {
            return {
              exists: () => true,
              data: () => structuredClone(cleanRoom.players['player-1']),
            };
          }
          return { exists: () => false, data: () => undefined };
        },
        update: txUpdateReject,
        set: txSetReject,
      }),
    );

    await expect(
      updateOwnPlayerEntryTransaction('SUBC-1001', 'player-1', (player) => ({
        nextPlayer: {
          ...player,
          trainerSheet: { avatarUrl: oversizedAvatar },
          updatedAt: 2700,
          lastPatchId: 'p1-img-overflow',
        },
        result: true,
      })),
    ).rejects.toThrow(RoomImageBudgetLimitError);
    expect(txUpdateReject).not.toHaveBeenCalled();
    expect(txSetReject).not.toHaveBeenCalled();

    // 2. Room already over budget allows non-increasing update (e.g., changing money)
    const overBudgetRoom = makeRoom();
    overBudgetRoom.players['player-1'] = {
      ...overBudgetRoom.players['player-1'],
      trainerSheet: { avatarUrl: oversizedAvatar },
    };
    const txUpdateAllow = vi.fn();
    const txSetAllow = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, cb) =>
      cb({
        get: async (ref: { path: string }) => {
          if (ref.path === 'rooms/SUBC-1001') {
            return {
              exists: () => true,
              data: () => structuredClone(overBudgetRoom),
            };
          }
          if (ref.path === 'rooms/SUBC-1001/players/player-1') {
            return {
              exists: () => true,
              data: () => structuredClone(overBudgetRoom.players['player-1']),
            };
          }
          return { exists: () => false, data: () => undefined };
        },
        update: txUpdateAllow,
        set: txSetAllow,
      }),
    );

    const allowedResult = await updateOwnPlayerEntryTransaction(
      'SUBC-1001',
      'player-1',
      (player) => ({
        nextPlayer: {
          ...player,
          money: 900,
          updatedAt: 2800,
          lastPatchId: 'p1-non-increasing',
        },
        result: 'ok',
      }),
    );

    expect(allowedResult).toBe('ok');
    expect(txUpdateAllow).toHaveBeenCalledTimes(1);
    expect(txSetAllow).not.toHaveBeenCalled();
  });

  it('updateOwnPlayerEntryTransaction returns mutator result without Firestore writes on no-op', async () => {
    const room = makeRoom();
    const txUpdate = vi.fn();
    const txSet = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, cb) =>
      cb({
        get: async (ref: { path: string }) => {
          if (ref.path === 'rooms/SUBC-1001') {
            return { exists: () => true, data: () => structuredClone(room) };
          }
          if (ref.path === 'rooms/SUBC-1001/players/player-1') {
            return {
              exists: () => true,
              data: () => structuredClone(room.players['player-1']),
            };
          }
          return { exists: () => false, data: () => undefined };
        },
        update: txUpdate,
        set: txSet,
      }),
    );

    const res = await updateOwnPlayerEntryTransaction(
      'SUBC-1001',
      'player-1',
      () => ({
        nextPlayer: null,
        result: { skipped: true },
      }),
    );

    expect(res).toEqual({ skipped: true });
    expect(txUpdate).not.toHaveBeenCalled();
    expect(txSet).not.toHaveBeenCalled();
  });

  it('subscribeToRoomIntents normalizes array payloads, coerces non-finite createdAt to 0, sorts deterministically, and forwards errors', () => {
    const received: RoomIntentDocument[][] = [];
    const onError = vi.fn();
    let capturedOnError: ((err: unknown) => void) | undefined;

    firestoreMocks.onSnapshot.mockImplementationOnce(
      (
        _target: unknown,
        onNext: (snap: { docs: Array<{ id: string; data: () => unknown }> }) => void,
        errCb: (err: unknown) => void,
      ) => {
        capturedOnError = errCb;
        onNext({
          docs: [
            {
              id: 'intent-z',
              data: () => ({
                status: 'pending',
                kind: 'map_ping',
                playerId: 'player-1',
                authUid: 'uid-player-1',
                payload: ['not', 'a', 'record'],
                createdAt: Number.NaN,
              }),
            },
            {
              id: 'intent-b',
              data: () => ({
                status: 'pending',
                kind: 'map_ping',
                playerId: 'player-1',
                authUid: 'uid-player-1',
                payload: { ok: true },
                createdAt: 100,
              }),
            },
            {
              id: 'intent-a',
              data: () => ({
                status: 'pending',
                kind: 'map_ping',
                playerId: 'player-1',
                authUid: 'uid-player-1',
                payload: null,
                createdAt: 100,
              }),
            },
            {
              id: 'intent-inf',
              data: () => ({
                status: 'pending',
                kind: 'map_ping',
                playerId: 'player-1',
                authUid: 'uid-player-1',
                payload: [1, 2, 3],
                createdAt: Number.POSITIVE_INFINITY,
              }),
            },
            {
              id: 'intent-neg-inf',
              data: () => ({
                status: 'pending',
                kind: 'map_ping',
                playerId: 'player-1',
                authUid: 'uid-player-1',
                payload: { valid: 1 },
                createdAt: Number.NEGATIVE_INFINITY,
              }),
            },
          ],
        });
        return vi.fn();
      },
    );

    subscribeToRoomIntents(
      'SUBC-1001',
      (intents) => received.push(intents),
      onError,
    );

    expect(received).toHaveLength(1);
    const intents = received[0];
    expect(intents.map((i) => i.id)).toEqual([
      'intent-inf',
      'intent-neg-inf',
      'intent-z',
      'intent-a',
      'intent-b',
    ]);
    expect(intents.map((i) => i.createdAt)).toEqual([0, 0, 0, 100, 100]);
    for (const intent of intents) {
      expect(Array.isArray(intent.payload)).toBe(false);
    }
    expect(intents.find((i) => i.id === 'intent-z')?.payload).toEqual({});
    expect(intents.find((i) => i.id === 'intent-inf')?.payload).toEqual({});
    expect(intents.find((i) => i.id === 'intent-a')?.payload).toEqual({});
    expect(intents.find((i) => i.id === 'intent-b')?.payload).toEqual({ ok: true });
    expect(intents.find((i) => i.id === 'intent-neg-inf')?.payload).toEqual({
      valid: 1,
    });

    const boom = new Error('snapshot listener failed');
    capturedOnError?.(boom);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(boom);
  });

  describe('Master-side combat intent authorization (validateAndApplyRoomIntent)', () => {
    function setupTxCapture(liveRoom: RoomDocument) {
      const updates: Array<{ ref: unknown; data: Record<string, unknown> }> = [];
      const deletes: unknown[] = [];
      firestoreMocks.runTransaction.mockImplementation(async (_db, cb) =>
        cb({
          get: async (ref: { path?: string }) => {
            if (ref?.path?.includes('/intents/')) {
              return { exists: () => true, data: () => ({ status: 'pending' }) };
            }
            return {
              exists: () => true,
              data: () => structuredClone(liveRoom),
            };
          },
          update: (ref: unknown, data: Record<string, unknown>) => {
            updates.push({ ref, data });
          },
          delete: (ref: unknown) => {
            deletes.push(ref);
          },
        }),
      );
      return { updates, deletes };
    }

    it('rejects all three combat intent kinds while battleStatus is idle with zero room writes', async () => {
      const room = makeRoom();
      room.roomCode = 'SEC-1001';
      room.arena.battleStatus = 'idle';
      room.arena.attackerId = null;
      room.arena.defenderId = null;
      room.arena.battlefield = {
        ...(room.arena.battlefield ?? {}),
        allySideIds: [],
        foeSideIds: [],
      } as BattlefieldState;
      const victimMon = room.players['player-2'].team[0];
      const ownBenchMon = makePokemon('p1-mon-b', 'Raichu');
      room.players['player-1'].team.push(ownBenchMon);

      const { updates } = setupTxCapture(room);

      const hitOutcome = await validateAndApplyRoomIntent(
        'SEC-1001',
        {
          id: 'intent-hit-idle',
          kind: 'arena_commit_combat_hit',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2000,
          payload: {
            payload: {
              extraUpdatedPokemons: [
                { ...victimMon, nickname: 'CANARY_HIT_VICTIM', currentHp: 0 },
              ],
              arenaPatch: {
                battleStatus: 'active',
                attackerId: 'canary-attacker-id',
              },
              liveBattlePatch: {
                lastActorName: 'CANARY_FORGED_ACTOR',
                captureResult: { captured: true } as unknown as NonNullable<
                  RoomDocument['liveBattle']['captureResult']
                >,
              },
              weather: 'sandstorm',
            },
          },
        },
        room,
      );
      expect(hitOutcome.ok).toBe(false);
      expect(updates).toHaveLength(0);

      const multiOutcome = await validateAndApplyRoomIntent(
        'SEC-1001',
        {
          id: 'intent-multi-idle',
          kind: 'arena_commit_multi_target_hit',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2001,
          payload: {
            payload: {
              attackerRefId: 'player-1:p1-mon-a',
              targetResolutions: [
                {
                  targetRefId: 'player-2:p2-mon-a',
                  updatedPokemon: { ...victimMon, currentHp: 0 },
                  damageDealt: 10,
                  koTriggered: true,
                },
              ],
              logEntries: [],
              weather: 'rain',
            },
          },
        },
        room,
      );
      expect(multiOutcome.ok).toBe(false);
      expect(updates).toHaveLength(0);

      const koOutcome = await validateAndApplyRoomIntent(
        'SEC-1001',
        {
          id: 'intent-ko-idle',
          kind: 'arena_deploy_multi_ko_replacements',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2002,
          payload: {
            payload: {
              replacements: [
                {
                  side: 'ally',
                  replacedRefId: 'player-1:p1-mon-a',
                  replacementRefId: 'player-1:p1-mon-b',
                  replacementDisplayName: 'Raichu',
                  replacementBaseInitiative: 5,
                },
              ],
            },
          },
        },
        room,
      );
      expect(koOutcome.ok).toBe(false);
      expect(updates).toHaveLength(0);
      expect(firestoreMocks.deleteDoc).toHaveBeenCalledTimes(3);
    });

    it('rejects unowned attacker/replacements, unparticipating victims, forged liveBattlePatch, disallowed arenaPatch, and unauthorized weather during active battle', async () => {
      const room = makeRoom();
      const benchedVictim = makePokemon('p2-bench-mon', 'Starmie');
      room.players['player-2'].team.push(benchedVictim);
      const ownBench = makePokemon('p1-mon-b', 'Raichu');
      room.players['player-1'].team.push(ownBench);
      room.weather = 'harsh-sunlight';

      const { updates } = setupTxCapture(room);

      // 1. Unparticipating victim Pokemon in extraUpdatedPokemons
      const unparticipatingRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-hit-unparticipating',
          kind: 'arena_commit_combat_hit',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2100,
          payload: {
            payload: {
              extraUpdatedPokemons: [
                { ...benchedVictim, nickname: 'TAMPERED', currentHp: 0 },
              ],
            },
          },
        },
        room,
      );
      expect(unparticipatingRes.ok).toBe(false);

      // 2. Forged liveBattlePatch.captureResult on single-target hit
      const captureForgeRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-hit-capture-forge',
          kind: 'arena_commit_combat_hit',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2101,
          payload: {
            payload: {
              liveBattlePatch: {
                damageApplied: true,
                captureResult: { captured: true },
              },
            },
          },
        },
        room,
      );
      expect(captureForgeRes.ok).toBe(false);

      // 3. Disallowed top-level arenaPatch key (attackerId / battleStatus)
      const arenaPatchRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-hit-bad-arena',
          kind: 'arena_commit_combat_hit',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2102,
          payload: {
            payload: {
              arenaPatch: {
                battleStatus: 'idle',
                attackerId: 'player-2:p2-mon-a',
              },
            },
          },
        },
        room,
      );
      expect(arenaPatchRes.ok).toBe(false);

      // 4. Unauthorized weather overwrite (harsh-sunlight -> rain) on single-target hit
      const singleWeatherRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-hit-bad-weather',
          kind: 'arena_commit_combat_hit',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2103,
          payload: {
            payload: {
              weather: 'rain',
            },
          },
        },
        room,
      );
      expect(singleWeatherRes.ok).toBe(false);

      // 5. Unowned attackerRefId on multi-target hit
      const multiUnownedRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-multi-unowned',
          kind: 'arena_commit_multi_target_hit',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2104,
          payload: {
            payload: {
              attackerRefId: 'player-2:p2-mon-a',
              targetResolutions: [],
              logEntries: [],
            },
          },
        },
        room,
      );
      expect(multiUnownedRes.ok).toBe(false);

      // 6. Unauthorized primal weather overwrite and forged captureResult on multi-target hit
      const multiWeatherRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-multi-bad-weather',
          kind: 'arena_commit_multi_target_hit',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2105,
          payload: {
            payload: {
              attackerRefId: 'player-1:p1-mon-a',
              targetResolutions: [],
              logEntries: [],
              weather: 'sandstorm',
            },
          },
        },
        room,
      );
      expect(multiWeatherRes.ok).toBe(false);

      const multiCaptureRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-multi-capture-forge',
          kind: 'arena_commit_multi_target_hit',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2106,
          payload: {
            payload: {
              attackerRefId: 'player-1:p1-mon-a',
              targetResolutions: [],
              logEntries: [],
              liveBattlePatch: {
                hitResolved: true,
                captureResult: { captured: true },
              },
            },
          },
        },
        room,
      );
      expect(multiCaptureRes.ok).toBe(false);

      // 7. Unowned replacedRefId / replacementRefId on multi-KO replacements
      const koUnownedRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-ko-unowned',
          kind: 'arena_deploy_multi_ko_replacements',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2107,
          payload: {
            payload: {
              replacements: [
                {
                  side: 'foe',
                  replacedRefId: 'player-2:p2-mon-a',
                  replacementRefId: 'player-2:p2-bench-mon',
                  replacementDisplayName: 'Starmie',
                  replacementBaseInitiative: 6,
                },
              ],
            },
          },
        },
        room,
      );
      expect(koUnownedRes.ok).toBe(false);
      expect(updates).toHaveLength(0);
    });

    it('re-validates against authoritative live roomDoc inside the transaction when caller snapshot is stale', async () => {
      const staleActiveRoom = makeRoom();
      staleActiveRoom.arena.battleStatus = 'active';
      const liveIdleRoom = structuredClone(staleActiveRoom);
      liveIdleRoom.arena.battleStatus = 'idle';

      const { updates, deletes } = setupTxCapture(liveIdleRoom);

      const res = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-stale-race',
          kind: 'arena_commit_combat_hit',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2200,
          payload: {
            payload: {
              defenderPokemon: {
                ...staleActiveRoom.players['player-2'].team[0],
                currentHp: 4,
              },
              liveBattlePatch: {
                damageApplied: true,
                hitResolved: true,
              },
            },
          },
        },
        staleActiveRoom,
      );

      expect(res.ok).toBe(false);
      expect(updates).toHaveLength(0);
      expect(deletes).toHaveLength(0);
      expect(firestoreMocks.deleteDoc).toHaveBeenCalledTimes(1);
    });

    it('allows legitimate active-battle combat hits, multi-target hits, and KO replacements while restricting opposing Pokemon to battle-safe fields', async () => {
      const room = makeRoom();
      const ownBench = makePokemon('p1-mon-b', 'Raichu');
      room.players['player-1'].team.push(ownBench);
      const opponentMon = room.players['player-2'].team[0];

      // 1. Single-target combat hit
      const singleCapture = setupTxCapture(room);
      const singleRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-hit-ok',
          kind: 'arena_commit_combat_hit',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2300,
          payload: {
            payload: {
              defenderPokemon: {
                ...opponentMon,
                nickname: 'FORGED_NICKNAME',
                currentHp: 6,
              },
              arenaPatch: {
                attackerActionNumber: 2,
              },
              liveBattlePatch: {
                damageApplied: true,
                effectsApplied: true,
                hitResolved: true,
                lastActorName: 'Ash',
              },
              weather: 'rain',
            },
          },
        },
        room,
      );
      expect(singleRes.ok).toBe(true);
      expect(singleCapture.updates).toHaveLength(1);
      expect(singleCapture.deletes).toHaveLength(1);
      const singleFields = singleCapture.updates[0].data;
      const syncedOpponentTeam = singleFields[
        'players.player-2.team'
      ] as PokemonInstance[];
      expect(syncedOpponentTeam[0].currentHp).toBe(6);
      expect(syncedOpponentTeam[0].nickname).toBe('Staryu');
      expect(singleFields.weather).toBe('rain');
      expect(singleFields['liveBattle.hitResolved']).toBe(true);
      expect('liveBattle.captureResult' in singleFields).toBe(false);

      // 2. Multi-target combat hit
      const multiCapture = setupTxCapture(room);
      const multiRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-multi-ok',
          kind: 'arena_commit_multi_target_hit',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2301,
          payload: {
            payload: {
              attackerRefId: 'player-1:p1-mon-a',
              targetResolutions: [
                {
                  targetRefId: 'player-2:p2-mon-a',
                  updatedPokemon: {
                    ...opponentMon,
                    nickname: 'FORGED_MULTI_NAME',
                    currentHp: 4,
                  },
                  damageDealt: 6,
                  koTriggered: false,
                },
              ],
              logEntries: [],
              weather: 'sunny',
              liveBattlePatch: {
                damageApplied: true,
                effectsApplied: true,
                hitResolved: true,
                lastActorName: 'Ash',
              },
            },
          },
        },
        room,
      );
      expect(multiRes.ok).toBe(true);
      expect(multiCapture.updates).toHaveLength(1);
      const multiFields = multiCapture.updates[0].data;
      const multiOpponentTeam = multiFields[
        'players.player-2.team'
      ] as PokemonInstance[];
      expect(multiOpponentTeam[0].currentHp).toBe(4);
      expect(multiOpponentTeam[0].nickname).toBe('Staryu');
      expect(multiFields.weather).toBe('sunny');
      expect(multiFields['liveBattle.damageApplied']).toBe(true);

      // 3. Multi-KO replacement for own team
      const koCapture = setupTxCapture(room);
      const koRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-ko-ok',
          kind: 'arena_deploy_multi_ko_replacements',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2302,
          payload: {
            payload: {
              replacements: [
                {
                  side: 'ally',
                  replacedRefId: 'player-1:p1-mon-a',
                  replacementRefId: 'player-1:p1-mon-b',
                  replacementDisplayName: 'Raichu',
                  replacementBaseInitiative: 5,
                },
              ],
            },
          },
        },
        room,
      );
      expect(koRes.ok).toBe(true);
      expect(koCapture.updates).toHaveLength(1);
      const nextArena = koCapture.updates[0].data.arena as RoomDocument['arena'];
      expect(nextArena.attackerId).toBe('player-1:p1-mon-b');
    });

    it('enforces liveBattlePatch allowlist and multi-target weather guards directly in roomHelpers/combat.ts', () => {
      const room = makeRoom();
      room.weather = 'harsh-sunlight';

      const singleRes = applyCombatHitResolutionInRoomDoc(
        room,
        {
          liveBattlePatch: {
            damageApplied: true,
            captureResult: { captured: true } as unknown as NonNullable<
              RoomDocument['liveBattle']['captureResult']
            >,
            ...({ forgedKey: 'evil' } as Record<string, unknown>),
          },
        },
        'patch-lb-guard',
        5000,
      );
      expect(singleRes.firestoreFields['liveBattle.damageApplied']).toBe(true);
      expect('liveBattle.captureResult' in singleRes.firestoreFields).toBe(false);
      expect('liveBattle.forgedKey' in singleRes.firestoreFields).toBe(false);

      const multiRes = applyMultiTargetCombatHitInRoomDoc(
        room,
        {
          attackerRefId: 'player-1:p1-mon-a',
          targetResolutions: [],
          logEntries: [],
          weather: 'rain',
          liveBattlePatch: {
            hitResolved: true,
            captureResult: { captured: true } as unknown as NonNullable<
              RoomDocument['liveBattle']['captureResult']
            >,
          },
        },
        'patch-mlb-guard',
        5001,
      );
      expect('weather' in multiRes.firestoreFields).toBe(false);
      expect(multiRes.firestoreFields['liveBattle.hitResolved']).toBe(true);
      expect('liveBattle.captureResult' in multiRes.firestoreFields).toBe(false);
    });

    it('firestore.rules enforces combat arenaPatch allowlist, blocks captureResult in liveBattlePatch, and validates arena_deploy_multi_ko_replacements', () => {
      expect(firestoreRulesText).toContain('function validPlayerCombatArenaPatch(arenaPatch)');
      expect(firestoreRulesText).toContain('function validPlayerCombatLiveBattlePatch(combatPayload)');
      expect(firestoreRulesText).toContain("!('captureResult' in combatPayload.liveBattlePatch)");
      expect(firestoreRulesText).toContain("kind != 'arena_deploy_multi_ko_replacements'");
      expect(firestoreRulesText).toContain('payload.payload.replacements is list');
    });
  });

  describe('live_battle_patch allowlist and capture provenance enforcement', () => {
    const setupLiveBattleTxCapture = (initialRoom: RoomDocument) => {
      let currentDoc = structuredClone(initialRoom);
      const updates: Array<Record<string, unknown>> = [];
      const deletedPaths: string[] = [];

      const applyDotPath = (
        docObj: Record<string, unknown>,
        fields: Record<string, unknown>,
      ) => {
        const clone = structuredClone(docObj);
        for (const [k, v] of Object.entries(fields)) {
          const parts = k.split('.');
          let cursor = clone;
          for (let i = 0; i < parts.length - 1; i += 1) {
            const part = parts[i];
            if (!cursor[part] || typeof cursor[part] !== 'object') {
              cursor[part] = {};
            }
            cursor = cursor[part] as Record<string, unknown>;
          }
          cursor[parts[parts.length - 1]] = structuredClone(v);
        }
        return clone;
      };

      firestoreMocks.runTransaction.mockImplementation(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: async (ref: { path?: string }) => {
              if (ref?.path?.includes('/intents/')) {
                return { exists: () => true, data: () => ({ status: 'pending' }) };
              }
              return {
                exists: () => true,
                data: () => structuredClone(currentDoc),
              };
            },
            update: (_ref: unknown, data: Record<string, unknown>) => {
              updates.push(data);
              currentDoc = applyDotPath(
                currentDoc as unknown as Record<string, unknown>,
                data,
              ) as unknown as RoomDocument;
            },
            delete: (ref: { path?: string }) => {
              if (ref?.path) deletedPaths.push(ref.path);
            },
          }),
      );

      return {
        getRoom: () => currentDoc,
        updates,
        deletedPaths,
      };
    };

    it('blocks forged live_battle_patch (hitResolved unlock, spoofed lastActorName, forged captureResult) and subsequent claim_captured_wild', async () => {
      const room = makeRoom();
      const wildMarker = makePokemon('wild-marker-1', 'Wild Pikachu');
      wildMarker.isWild = true;
      room.wildRoster = [wildMarker];
      room.players['player-1'].team = [];
      room.liveBattle.hitResolved = true;
      room.liveBattle.captureResult = null;

      const forgedPokemon = makePokemon('forged-mewtwo-1', 'Forged Mewtwo');
      forgedPokemon.speciesId = 'mewtwo';
      forgedPokemon.rank = 'master';

      const capture = setupLiveBattleTxCapture(room);

      const patchIntent: RoomIntentDocument = {
        id: 'intent-patch-1',
        kind: 'live_battle_patch',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 1700000000000,
        payload: {
          patch: {
            hitResolved: false,
            accuracyResult: null,
            lastActorName: 'SpoofedMasterMarker',
            captureResult: {
              caught: true,
              capturedWildInstanceId: 'wild-marker-1',
              capturedWildRefId: 'wild:wild-marker-1',
              caughtPokemon: forgedPokemon,
            },
          },
        },
      };

      const patchRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        patchIntent,
        capture.getRoom(),
      );
      expect(patchRes.ok).toBe(false);

      const claimIntent: RoomIntentDocument = {
        id: 'intent-claim-1',
        kind: 'claim_captured_wild',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 1700000000001,
        payload: {
          fallbackWildInstanceId: 'wild-marker-1',
          fallbackWildRefId: 'wild:wild-marker-1',
        },
      };
      const claimRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        claimIntent,
        capture.getRoom(),
      );
      expect(claimRes.ok).toBe(false);

      const finalRoom = capture.getRoom();
      expect(finalRoom.liveBattle.hitResolved).toBe(true);
      expect(finalRoom.liveBattle.captureResult).toBeNull();
      expect(finalRoom.liveBattle.lastActorName).not.toBe('SpoofedMasterMarker');
      expect(finalRoom.wildRoster.map((w) => w.instanceId)).toEqual(['wild-marker-1']);
      expect(finalRoom.players['player-1'].team).toEqual([]);
      expect(capture.updates).toHaveLength(0);
    });

    it('rejects non-master live_battle_patch intents with disallowed, unknown, dotted, or prototype-polluting keys', async () => {
      const room = makeRoom();
      room.liveBattle.hitResolved = true;

      const disallowedPatches: Array<Record<string, unknown>> = [
        { captureResult: { outcome: 'caught' } },
        { hitResolved: false },
        { hitResolved: true },
        { damageApplied: true },
        { effectsApplied: true },
        { updatedAt: 999999 },
        { unknownKey: 'evil' },
        { 'nested.key': 'evil' },
        { constructor: 'evil' },
        { prototype: 'evil' },
        JSON.parse('{"__proto__":{"polluted":true}}') as Record<string, unknown>,
      ];

      for (let i = 0; i < disallowedPatches.length; i += 1) {
        const capture = setupLiveBattleTxCapture(room);
        const res = await validateAndApplyRoomIntent(
          'SUBC-1001',
          {
            id: `intent-bad-lb-${i}`,
            kind: 'live_battle_patch',
            playerId: 'player-1',
            authUid: 'uid-player-1',
            status: 'pending',
            createdAt: 1700000001000 + i,
            payload: { patch: disallowedPatches[i] },
          },
          room,
        );
        expect(res.ok).toBe(false);
        expect(capture.updates).toHaveLength(0);
      }

      // Non-object / array patch is also rejected
      const captureArr = setupLiveBattleTxCapture(room);
      const arrRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-bad-lb-array',
          kind: 'live_battle_patch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000002000,
          payload: { patch: ['selectedMoveId'] },
        },
        room,
      );
      expect(arrRes.ok).toBe(false);
      expect(captureArr.updates).toHaveLength(0);

      // Inactive battle rejects player live_battle_patch combat updates and deletes intent doc
      const inactiveRoom = makeRoom();
      inactiveRoom.arena.battleStatus = 'idle';
      const captureInactive = setupLiveBattleTxCapture(inactiveRoom);
      firestoreMocks.deleteDoc.mockClear();
      const inactiveRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-inactive-lb-1',
          kind: 'live_battle_patch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000002001,
          payload: { patch: { selectedMoveId: 'thunderbolt', extraDice: 1 } },
        },
        inactiveRoom,
      );
      expect(inactiveRes.ok).toBe(false);
      expect(captureInactive.updates).toHaveLength(0);
      expect(firestoreMocks.deleteDoc).toHaveBeenCalledTimes(1);
    });

    it('accepts allowlisted player live_battle_patch keys, ignores patch.lastActorName, and writes authoritative actor.trainerName', async () => {
      const room = makeRoom();
      room.players['player-1'].trainerName = 'Ash Ketchum';
      const capture = setupLiveBattleTxCapture(room);

      const res = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-ok-lb-1',
          kind: 'live_battle_patch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000003000,
          payload: {
            patch: {
              selectedMoveId: 'thunderbolt',
              ballId: 'ultra-ball',
              holdBackHalf: true,
              shieldActive: true,
              extraDice: 2,
              manualTargetIds: ['wild:wild-1'],
              useZMoveNext: true,
              lastActorName: 'SpoofedMaster',
            },
          },
        },
        room,
      );

      expect(res.ok).toBe(true);
      expect(capture.updates).toHaveLength(1);
      expect(capture.updates[0]).toMatchObject({
        'liveBattle.selectedMoveId': 'thunderbolt',
        'liveBattle.ballId': 'ultra-ball',
        'liveBattle.holdBackHalf': true,
        'liveBattle.shieldActive': true,
        'liveBattle.extraDice': 2,
        'liveBattle.manualTargetIds': ['wild:wild-1'],
        'liveBattle.useZMoveNext': true,
        'liveBattle.lastActorName': 'Ash Ketchum',
      });

      // Blank trainerName falls back to 'Allenatore'
      room.players['player-1'].trainerName = '   ';
      const captureFallback = setupLiveBattleTxCapture(room);
      const fallbackRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-ok-lb-2',
          kind: 'live_battle_patch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000003001,
          payload: {
            patch: {
              holdBackHalf: false,
              lastActorName: 'SpoofedAgain',
            },
          },
        },
        room,
      );
      expect(fallbackRes.ok).toBe(true);
      expect(captureFallback.updates[0]['liveBattle.lastActorName']).toBe('Allenatore');
    });

    it('applyClaimCapturedWildInRoomDoc rejects missing wildRoster entries, non-caught outcomes, and uncatchable wilds, and derives claimed Pokemon from authoritative wildRoster', () => {
      const baseWild = makePokemon('wild-real-1', 'Wild Rattata');
      baseWild.speciesId = 'rattata';
      baseWild.rank = 'starter';
      baseWild.isWild = true;
      baseWild.knownMoveIds = ['tackle'];

      const forgedPokemon = makePokemon('forged-1', 'Forged Arceus');
      forgedPokemon.speciesId = 'arceus';
      forgedPokemon.rank = 'master';
      forgedPokemon.knownMoveIds = ['judgment'];

      // 1. Missing wild in wildRoster is rejected
      const roomMissingWild = makeRoom();
      roomMissingWild.wildRoster = [];
      roomMissingWild.liveBattle.captureResult = {
        parameters: {
          ball: { id: 'poke-ball', nameIt: 'Poké Ball', baseDice: 4, descriptionIt: '' },
          requiredSuccesses: 2,
          sealDice: 4,
          hpBonus: 0,
          statusBonus: 0,
          bonusSuccesses: 0,
          faintedPenalty: false,
          uncatchable: false,
          neededRollSuccesses: 2,
          probability: 0.5,
          formulaText: '',
        },
        roll: { dice: [6, 6, 1, 1], successes: 2, diceCount: 4 },
        totalSuccesses: 2,
        outcome: 'caught',
        ballDestroyed: false,
        caughtPokemon: forgedPokemon,
        capturedWildInstanceId: 'wild-nonexistent',
        capturedWildRefId: 'wild:wild-nonexistent',
        summaryText: 'Caught',
      };
      const missingRes = applyClaimCapturedWildInRoomDoc(roomMissingWild, 'player-1');
      expect(missingRes.ok).toBe(false);

      // 2. Non-'caught' outcome is rejected even if caughtPokemon is populated
      const roomEscaped = makeRoom();
      roomEscaped.wildRoster = [baseWild];
      roomEscaped.liveBattle.captureResult = {
        ...roomMissingWild.liveBattle.captureResult,
        outcome: 'escaped',
        capturedWildInstanceId: 'wild-real-1',
        capturedWildRefId: 'wild:wild-real-1',
      };
      const escapedRes = applyClaimCapturedWildInRoomDoc(roomEscaped, 'player-1');
      expect(escapedRes.ok).toBe(false);

      // 3. Uncatchable wild is rejected
      const roomUncatchable = makeRoom();
      roomUncatchable.wildRoster = [{ ...baseWild, specialWildTag: 'uncatchable' }];
      roomUncatchable.liveBattle.captureResult = {
        ...roomMissingWild.liveBattle.captureResult,
        outcome: 'caught',
        capturedWildInstanceId: 'wild-real-1',
        capturedWildRefId: 'wild:wild-real-1',
      };
      const uncatchableRes = applyClaimCapturedWildInRoomDoc(roomUncatchable, 'player-1');
      expect(uncatchableRes.ok).toBe(false);

      // 4. Valid capture constructs claimed Pokemon strictly from authoritative wildRoster entry, ignoring tampered caughtPokemon payload
      const roomAuth = makeRoom();
      roomAuth.wildRoster = [baseWild];
      roomAuth.players['player-1'].team = [];
      roomAuth.liveBattle.captureResult = {
        ...roomMissingWild.liveBattle.captureResult,
        outcome: 'caught',
        caughtPokemon: forgedPokemon,
        capturedWildInstanceId: 'wild-real-1',
        capturedWildRefId: 'wild:wild-real-1',
      };
      const authRes = applyClaimCapturedWildInRoomDoc(roomAuth, 'player-1');
      expect(authRes.ok).toBe(true);
      expect(authRes.claimedPokemon?.speciesId).toBe('rattata');
      expect(authRes.claimedPokemon?.nickname).toBe('Wild Rattata');
      expect(authRes.claimedPokemon?.rank).toBe('starter');
      expect(authRes.claimedPokemon?.knownMoveIds).toEqual(['tackle']);
      expect(authRes.claimedPokemon?.isWild).toBe(false);
      expect(authRes.nextWildRoster).toEqual([]);
    });

    it('keeps firestore.rules live_battle_patch allowlist synchronized with PLAYER_ALLOWED_LIVE_BATTLE_PATCH_KEYS', () => {
      const fnMatch = firestoreRulesText.match(
        /function validPlayerLiveBattlePatchIntent\(\)\s*\{[\s\S]*?payload\.patch\.keys\(\)\.hasOnly\(\[([\s\S]*?)\]\)/,
      );
      expect(fnMatch).not.toBeNull();
      const rulesKeys = Array.from(fnMatch![1].matchAll(/'([^']+)'/g)).map(
        (m) => m[1],
      );
      const expectedRulesKeys = [
        ...PLAYER_ALLOWED_LIVE_BATTLE_PATCH_KEYS,
        'lastActorName',
      ];
      expect(new Set(rulesKeys)).toEqual(new Set(expectedRulesKeys));
      expect(rulesKeys).not.toContain('captureResult');
      expect(rulesKeys).not.toContain('hitResolved');
      expect(rulesKeys).not.toContain('damageApplied');
      expect(rulesKeys).not.toContain('effectsApplied');
      expect(rulesKeys).not.toContain('updatedAt');
      expect(firestoreRulesText).toContain('validPlayerLiveBattlePatchIntent()');
      expect(firestoreRulesText).toContain('validPlayerClaimCapturedWildIntent()');
      expect(firestoreRulesText).toContain('validPlayerAttemptWildCaptureIntent()');
      expect(firestoreRulesText).toContain("'attempt_wild_capture'");
      expect(firestoreRulesText).toContain('payload.fallbackWildInstanceId == null');
      expect(firestoreRulesText).toContain('payload.fallbackWildRefId == null');
    });

    it('resets damageApplied, effectsApplied, and hitResolved on Master side for valid new roll/clear patches, without unlocking hitResolved on damage-only patches', async () => {
      const room = makeRoom();
      room.liveBattle.damageApplied = true;
      room.liveBattle.effectsApplied = true;
      room.liveBattle.hitResolved = true;

      // 1. New accuracyResult resets all 3 combat resolution flags
      const cap1 = setupLiveBattleTxCapture(room);
      const accRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-lb-acc',
          kind: 'live_battle_patch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000010001,
          payload: {
            patch: {
              selectedMoveId: 'thunderbolt',
              accuracyResult: {
                pool: 4,
                dice: [5, 6, 2, 1],
                successes: 2,
                hit: true,
                isCritical: false,
                isBotch: false,
              },
              reactionResult: null,
              damageResult: null,
            },
          },
        },
        cap1.getRoom(),
      );
      expect(accRes.ok).toBe(true);
      expect(cap1.getRoom().liveBattle.damageApplied).toBe(false);
      expect(cap1.getRoom().liveBattle.effectsApplied).toBe(false);
      expect(cap1.getRoom().liveBattle.hitResolved).toBe(false);

      // 2. Clearing accuracyResult (out-of-range miss / two-turn prep move) also resets flags
      const roomClear = makeRoom();
      roomClear.liveBattle.damageApplied = true;
      roomClear.liveBattle.effectsApplied = true;
      roomClear.liveBattle.hitResolved = true;
      const cap2 = setupLiveBattleTxCapture(roomClear);
      const clearRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-lb-clear',
          kind: 'live_battle_patch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000010002,
          payload: {
            patch: {
              selectedMoveId: 'dig',
              accuracyResult: null,
              reactionResult: null,
              damageResult: null,
            },
          },
        },
        cap2.getRoom(),
      );
      expect(clearRes.ok).toBe(true);
      expect(cap2.getRoom().liveBattle.damageApplied).toBe(false);
      expect(cap2.getRoom().liveBattle.effectsApplied).toBe(false);
      expect(cap2.getRoom().liveBattle.hitResolved).toBe(false);

      // 3. Updating damageResult while hitResolved is NOT true resets flags
      const roomDmg = makeRoom();
      roomDmg.liveBattle.damageApplied = true;
      roomDmg.liveBattle.effectsApplied = true;
      roomDmg.liveBattle.hitResolved = false;
      const cap3 = setupLiveBattleTxCapture(roomDmg);
      const dmgRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-lb-dmg-open',
          kind: 'live_battle_patch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000010003,
          payload: {
            patch: {
              damageResult: {
                pool: 5,
                dice: [4, 5, 6, 2, 1],
                successes: 3,
                finalDamage: 3,
                formulaSummaryText: '3 danni',
              },
            },
          },
        },
        cap3.getRoom(),
      );
      expect(dmgRes.ok).toBe(true);
      expect(cap3.getRoom().liveBattle.damageApplied).toBe(false);
      expect(cap3.getRoom().liveBattle.effectsApplied).toBe(false);
      expect(cap3.getRoom().liveBattle.hitResolved).toBe(false);

      // 4. Updating damageResult while hitResolved IS true does NOT unlock hitResolved
      const roomLocked = makeRoom();
      roomLocked.liveBattle.damageApplied = true;
      roomLocked.liveBattle.effectsApplied = true;
      roomLocked.liveBattle.hitResolved = true;
      const cap4 = setupLiveBattleTxCapture(roomLocked);
      const lockedRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-lb-dmg-locked',
          kind: 'live_battle_patch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000010004,
          payload: {
            patch: {
              damageResult: {
                pool: 5,
                dice: [4, 5, 6, 2, 1],
                successes: 3,
                finalDamage: 3,
                formulaSummaryText: '3 danni',
              },
            },
          },
        },
        cap4.getRoom(),
      );
      expect(lockedRes.ok).toBe(true);
      expect(cap4.getRoom().liveBattle.hitResolved).toBe(true);
      expect(cap4.getRoom().liveBattle.damageApplied).toBe(true);
      expect(cap4.getRoom().liveBattle.effectsApplied).toBe(true);
    });

    it('validates and executes attempt_wild_capture atomically (participation, target, stock, catch, Ball Fetch, and freePokeballs override)', async () => {
      const testSpeciesMap = {
        pikachu: {
          id: 'pikachu',
          dexNumber: 25,
          name: 'Pikachu',
          nameIt: 'Pikachu',
          types: ['Electric'],
          rank: 'starter',
          baseStats: {
            hp: 3,
            strength: 2,
            dexterity: 3,
            vitality: 2,
            special: 2,
            insight: 2,
          },
          maxStats: {
            hp: 5,
            strength: 4,
            dexterity: 5,
            vitality: 4,
            special: 4,
            insight: 4,
          },
          abilities: ['static'],
          weightKg: 6,
          heightM: 0.4,
          descriptionIt: '',
          learnset: [],
        } as unknown as import('../types').PokemonSpecies,
      };

      const buildCaptureRoom = () => {
        const r = makeRoom();
        const ally = makePokemon('p1-mon-1', 'Yamper');
        ally.abilityId = 'ball-fetch';
        const wild = makePokemon('wild-1', 'Wild Pikachu');
        wild.isWild = true;
        wild.rank = 'starter';
        wild.currentHp = 2;
        r.players['player-1'].team = [ally];
        r.players['player-1'].inventory = { 'poke-ball': 2, 'master-ball': 1 };
        r.players['player-2'].team = [makePokemon('p2-mon-1', 'Staryu')];
        r.players['player-2'].inventory = { 'poke-ball': 2 };
        r.wildRoster = [wild];
        r.arena.battleStatus = 'active';
        r.arena.round = 1;
        r.arena.attackerId = 'player-1:p1-mon-1';
        r.arena.defenderId = 'wild:wild-1';
        r.arena.battlefield = {
          ...(r.arena.battlefield as import('../types').BattlefieldState),
          allySideIds: ['player-1:p1-mon-1'],
          foeSideIds: ['wild:wild-1'],
          ballFetchTriggeredByRefIds: [],
        };
        r.arena.turnTracker = {
          active: true,
          round: 1,
          freeplayPaused: false,
          activeTurnRefId: 'player-1:p1-mon-1',
          entries: [
            {
              refId: 'player-1:p1-mon-1',
              ownerId: 'player-1',
              displayName: 'Yamper',
              side: 'players',
              baseInitiative: 7,
              initiativeDie: 3,
              initiativeTotal: 10,
              actionsUsed: 0,
              turnCompleted: false,
            },
            {
              refId: 'wild:wild-1',
              ownerId: 'wild',
              displayName: 'Wild Pikachu',
              side: 'foes',
              baseInitiative: 6,
              initiativeDie: 2,
              initiativeTotal: 8,
              actionsUsed: 0,
              turnCompleted: false,
            },
          ],
        };
        return r;
      };

      // 1. Validation rejections leave inventory and liveBattle untouched
      // 1a. Spectator (player-2 not in active battle)
      const spectatorRoom = buildCaptureRoom();
      const capSpec = setupLiveBattleTxCapture(spectatorRoom);
      const specRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-cap-spec',
          kind: 'attempt_wild_capture',
          playerId: 'player-2',
          authUid: 'uid-player-2',
          status: 'pending',
          createdAt: 1700000020001,
          payload: { ballId: 'poke-ball', defenderRefId: 'wild:wild-1' },
        },
        capSpec.getRoom(),
        { speciesMap: testSpeciesMap, rng: () => 0.9 },
      );
      expect(specRes.ok).toBe(false);
      expect(capSpec.getRoom().players['player-2'].inventory?.['poke-ball']).toBe(2);
      expect(capSpec.getRoom().liveBattle.captureResult).toBeNull();

      // 1b. Uncatchable wild target
      const uncatchRoom = buildCaptureRoom();
      uncatchRoom.wildRoster[0].specialWildTag = 'uncatchable';
      const capUncatch = setupLiveBattleTxCapture(uncatchRoom);
      const uncatchRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-cap-uncatch',
          kind: 'attempt_wild_capture',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000020002,
          payload: { ballId: 'poke-ball', defenderRefId: 'wild:wild-1' },
        },
        capUncatch.getRoom(),
        { speciesMap: testSpeciesMap, rng: () => 0.9 },
      );
      expect(uncatchRes.ok).toBe(false);
      expect(capUncatch.getRoom().players['player-1'].inventory?.['poke-ball']).toBe(2);

      // 1c. Out of Poké Balls (when freePokeballs is false)
      const noBallRoom = buildCaptureRoom();
      noBallRoom.players['player-1'].inventory = { 'poke-ball': 0 };
      const capNoBall = setupLiveBattleTxCapture(noBallRoom);
      const noBallRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-cap-noball',
          kind: 'attempt_wild_capture',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000020003,
          payload: { ballId: 'poke-ball', defenderRefId: 'wild:wild-1' },
        },
        capNoBall.getRoom(),
        { speciesMap: testSpeciesMap, rng: () => 0.9 },
      );
      expect(noBallRes.ok).toBe(false);
      expect(capNoBall.getRoom().liveBattle.captureResult).toBeNull();

      // 2. Atomic successful capture: deducts ball, binds wild IDs, increments turn action, appends log
      const catchRoom = buildCaptureRoom();
      const capCatch = setupLiveBattleTxCapture(catchRoom);
      const catchRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-cap-ok',
          kind: 'attempt_wild_capture',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000020004,
          payload: {
            ballId: 'master-ball',
            defenderRefId: 'wild:wild-1',
            options: { inCave: false, isNight: false, inWater: false },
          },
        },
        capCatch.getRoom(),
        { speciesMap: testSpeciesMap, rng: () => 0.9 },
      );
      expect(catchRes.ok).toBe(true);
      const afterCatch = capCatch.getRoom();
      expect(afterCatch.players['player-1'].inventory?.['master-ball'] ?? 0).toBe(0);
      expect(afterCatch.liveBattle.captureResult?.outcome).toBe('caught');
      expect(afterCatch.liveBattle.captureResult?.capturedWildInstanceId).toBe('wild-1');
      expect(afterCatch.liveBattle.captureResult?.capturedWildRefId).toBe('wild:wild-1');
      expect(afterCatch.arena.turnTracker?.entries[0].actionsUsed).toBe(1);
      expect(afterCatch.arena.attackerActionNumber).toBe(2);
      expect(afterCatch.arena.combatLog.length).toBeGreaterThan(0);

      // 3. Atomic critical fail with Ball Fetch: refunds destroyed ball, records ballFetchTriggeredByRefIds, logs note
      const fetchRoom = buildCaptureRoom();
      const capFetch = setupLiveBattleTxCapture(fetchRoom);
      const fetchRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-cap-fetch',
          kind: 'attempt_wild_capture',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000020005,
          payload: { ballId: 'poke-ball', defenderRefId: 'wild:wild-1' },
        },
        capFetch.getRoom(),
        { speciesMap: testSpeciesMap, rng: () => 0.0 },
      );
      expect(fetchRes.ok).toBe(true);
      const afterFetch = capFetch.getRoom();
      expect(afterFetch.liveBattle.captureResult?.outcome).toBe('critical_failure');
      expect(afterFetch.players['player-1'].inventory?.['poke-ball']).toBe(2);
      expect(afterFetch.arena.battlefield?.ballFetchTriggeredByRefIds).toContain(
        'player-1:p1-mon-1',
      );
      expect(
        afterFetch.arena.combatLog.some((e) => e.text.includes('Raccattapalle')),
      ).toBe(true);

      // 4. freePokeballs Master override allows capture with 0 balls and does not deduct stock
      const freeRoom = buildCaptureRoom();
      freeRoom.arena.freePokeballs = true;
      freeRoom.players['player-1'].inventory = { 'poke-ball': 0 };
      const capFree = setupLiveBattleTxCapture(freeRoom);
      const freeRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-cap-free',
          kind: 'attempt_wild_capture',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000020006,
          payload: { ballId: 'poke-ball', defenderRefId: 'wild:wild-1' },
        },
        capFree.getRoom(),
        { speciesMap: testSpeciesMap, rng: () => 0.99 },
      );
      expect(freeRes.ok).toBe(true);
      expect(capFree.getRoom().players['player-1'].inventory?.['poke-ball']).toBe(0);
      expect(capFree.getRoom().liveBattle.captureResult?.outcome).toBe('caught');
    });
  });

  describe('Arena intent battle participation, ownership, allowlist, and bounds validation', () => {
    function makeBattleRoomWithSpectator(): RoomDocument {
      const room = makeRoom();
      room.players['player-1'].team = [
        makePokemon('p1-mon-a', 'Sparky'),
        makePokemon('p1-mon-b', 'Raichu'),
      ];
      room.players['player-2'].team = [
        makePokemon('p2-mon-a', 'Staryu'),
        makePokemon('p2-mon-b', 'Starmie'),
      ];
      room.players['player-spectator'] = {
        playerId: 'player-spectator',
        authUid: 'uid-spectator',
        trainerName: 'Brock',
        trainerRank: 'rookie',
        role: 'player',
        team: [makePokemon('spec-mon-a', 'Onix')],
        pcBox: [],
        inventory: {},
        money: 100,
        joinedAt: 1003,
        updatedAt: 1003,
        lastPatchId: 'spec-init',
      };
      room.arena.battleStatus = 'active';
      room.arena.attackerId = 'player-1:p1-mon-a';
      room.arena.defenderId = 'player-2:p2-mon-a';
      room.arena.battlefield = {
        ...(room.arena.battlefield ?? {}),
        terrain: 'none',
        allySideIds: ['player-1:p1-mon-a'],
        foeSideIds: ['player-2:p2-mon-a'],
      } as BattlefieldState;
      const existingReaction = {
        id: 'existing-react-1',
        createdAt: 1500,
        moveId: 'thunder-shock',
        moveName: 'Tuonoshock',
        category: 'Special' as const,
        attackerRefId: 'player-1:p1-mon-a',
        attackerName: 'Sparky',
        defenderRefId: 'player-2:p2-mon-a',
        defenderName: 'Staryu',
        defenderOwnerPlayerId: 'player-2',
        accuracySuccesses: 2,
        accuracyDice: [6, 6, 1],
        isCritical: false,
        canEvade: true,
        canClash: true,
        status: 'pending' as const,
      };
      room.arena.pendingReactions = [existingReaction];
      room.arena.pendingReaction = existingReaction;
      return room;
    }

    function setupArenaTxCapture(room: RoomDocument): {
      updates: Array<Record<string, unknown>>;
    } {
      const updates: Array<Record<string, unknown>> = [];
      firestoreMocks.runTransaction.mockImplementation(
        async (
          _db: unknown,
          cb: (tx: {
            get: (ref?: { path?: string }) => Promise<{ exists: () => boolean; data: () => unknown }>;
            update: (_ref: unknown, data: Record<string, unknown>) => void;
            delete: () => void;
          }) => Promise<unknown>,
        ) =>
          cb({
            get: async (ref?: { path?: string }) => {
              if (ref?.path?.includes('/intents/')) {
                return { exists: () => true, data: () => ({ status: 'pending' }) };
              }
              return { exists: () => true, data: () => room };
            },
            update: (_ref: unknown, data: Record<string, unknown>) => {
              updates.push(data);
            },
            delete: vi.fn(),
          }),
      );
      return { updates };
    }

    it('rejects all nine arena intent handlers from a non-participating spectator with zero root room writes', async () => {
      const room = makeBattleRoomWithSpectator();
      const capture = setupArenaTxCapture(room);

      const spectatorIntents: RoomIntentDocument[] = [
        {
          id: 'sec-ko-1',
          kind: 'arena_patch_pokemon',
          playerId: 'player-spectator',
          authUid: 'uid-spectator',
          status: 'pending',
          createdAt: 2000,
          payload: {
            refId: 'player-2:p2-mon-a',
            patch: { currentHp: 0, currentWill: 0 },
          },
        },
        {
          id: 'sec-bp-1',
          kind: 'arena_baton_pass_switch',
          playerId: 'player-spectator',
          authUid: 'uid-spectator',
          status: 'pending',
          createdAt: 2001,
          payload: {
            payload: {
              side: 'defender',
              outgoingPokemonId: 'p2-mon-a',
              incomingPokemonId: 'p2-mon-b',
              incomingRefId: 'player-2:p2-mon-b',
            },
          },
        },
        {
          id: 'sec-stat-1',
          kind: 'arena_apply_move_stat_change',
          playerId: 'player-spectator',
          authUid: 'uid-spectator',
          status: 'pending',
          createdAt: 2002,
          payload: { side: 'attacker', key: 'canaryStatKey', delta: -3 },
        },
        {
          id: 'sec-stat-2',
          kind: 'arena_apply_move_stat_change',
          playerId: 'player-spectator',
          authUid: 'uid-spectator',
          status: 'pending',
          createdAt: 2003,
          payload: { side: 'attacker', key: 'strength', delta: -2 },
        },
        {
          id: 'sec-react-single',
          kind: 'arena_set_pending_reaction',
          playerId: 'player-spectator',
          authUid: 'uid-spectator',
          status: 'pending',
          createdAt: 2004,
          payload: { prompt: room.arena.pendingReaction },
        },
        {
          id: 'sec-react-multi',
          kind: 'arena_set_pending_reactions',
          playerId: 'player-spectator',
          authUid: 'uid-spectator',
          status: 'pending',
          createdAt: 2005,
          payload: { prompts: room.arena.pendingReactions },
        },
        {
          id: 'sec-action-num',
          kind: 'arena_set_action_number',
          playerId: 'player-spectator',
          authUid: 'uid-spectator',
          status: 'pending',
          createdAt: 2006,
          payload: { side: 'attacker', actionNum: 5 },
        },
        {
          id: 'sec-entry-ability',
          kind: 'arena_enqueue_entry_ability_prompts',
          playerId: 'player-spectator',
          authUid: 'uid-spectator',
          status: 'pending',
          createdAt: 2007,
          payload: {
            prompts: [
              {
                id: 'entry-spec-1',
                combatantRefId: 'player-1:p1-mon-a',
                combatantName: 'Sparky',
                abilityId: 'intimidate',
                abilityNameIt: 'Prepotenza',
                summaryIt: 'Riduce Forza.',
                createdAt: 2007,
              },
            ],
          },
        },
        {
          id: 'sec-ball-fetch',
          kind: 'arena_record_ball_fetch',
          playerId: 'player-spectator',
          authUid: 'uid-spectator',
          status: 'pending',
          createdAt: 2008,
          payload: { refId: 'player-1:p1-mon-a' },
        },
        {
          id: 'sec-battlefield',
          kind: 'arena_update_battlefield',
          playerId: 'player-spectator',
          authUid: 'uid-spectator',
          status: 'pending',
          createdAt: 2009,
          payload: { patch: { terrain: 'grassy' } },
        },
      ];

      for (const intent of spectatorIntents) {
        const res = await validateAndApplyRoomIntent('SEC-9001', intent, room);
        expect(res.ok).toBe(false);
      }
      expect(capture.updates).toHaveLength(0);
    });

    it('rejects cross-player ownership violations, disallowed stat keys, and empty prompt overwrites even from an active participant', async () => {
      const room = makeBattleRoomWithSpectator();
      const capture = setupArenaTxCapture(room);

      // 1. Active participant cannot set action number for opponent's side
      const badActionSide = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'act-cross-1',
          kind: 'arena_set_action_number',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2100,
          payload: { side: 'defender', actionNum: 4 },
        },
        room,
      );
      expect(badActionSide.ok).toBe(false);

      // 2. Active participant cannot inject arbitrary or dotted stat keys
      for (const badKey of ['canaryStatKey', 'strength.nested', '__proto__', '']) {
        const badStat = await validateAndApplyRoomIntent(
          'SEC-9001',
          {
            id: `stat-bad-${badKey}`,
            kind: 'arena_apply_move_stat_change',
            playerId: 'player-1',
            authUid: 'uid-player-1',
            status: 'pending',
            createdAt: 2101,
            payload: { side: 'defender', key: badKey, delta: -2 },
          },
          room,
        );
        expect(badStat.ok).toBe(false);
      }

      // 3. Active participant cannot Baton Pass switch opponent's side or unowned Pokemon
      const badBpSide = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'bp-cross-side',
          kind: 'arena_baton_pass_switch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2102,
          payload: {
            payload: {
              side: 'defender',
              outgoingPokemonId: 'p1-mon-a',
              incomingPokemonId: 'p1-mon-b',
              incomingRefId: 'player-1:p1-mon-b',
            },
          },
        },
        room,
      );
      expect(badBpSide.ok).toBe(false);

      const badBpUnowned = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'bp-cross-mon',
          kind: 'arena_baton_pass_switch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2103,
          payload: {
            payload: {
              side: 'attacker',
              outgoingPokemonId: 'p1-mon-a',
              incomingPokemonId: 'p2-mon-b',
              incomingRefId: 'player-2:p2-mon-b',
            },
          },
        },
        room,
      );
      expect(badBpUnowned.ok).toBe(false);

      // 4. Active participant cannot record Ball Fetch for another player's Pokemon
      const badBallFetch = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'bf-cross-1',
          kind: 'arena_record_ball_fetch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2104,
          payload: { refId: 'player-2:p2-mon-a' },
        },
        room,
      );
      expect(badBallFetch.ok).toBe(false);

      // 5. Active participant cannot wipe active pending reaction queue with null, [], or malformed prompts
      const badReactNull = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'react-null',
          kind: 'arena_set_pending_reaction',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2105,
          payload: { prompt: null },
        },
        room,
      );
      expect(badReactNull.ok).toBe(false);

      const badReactMalformed = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'react-malformed',
          kind: 'arena_set_pending_reactions',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2106,
          payload: { prompts: [{ invalid: true }] },
        },
        room,
      );
      expect(badReactMalformed.ok).toBe(false);

      const badEntryEmpty = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'entry-empty',
          kind: 'arena_enqueue_entry_ability_prompts',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2107,
          payload: { prompts: [{ invalid: true }] },
        },
        room,
      );
      expect(badEntryEmpty.ok).toBe(false);

      // 6. Active participant cannot patch an unowned benched Pokemon
      const badPatchBenched = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'patch-benched',
          kind: 'arena_patch_pokemon',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2108,
          payload: { refId: 'player-2:p2-mon-b', patch: { currentHp: 0 } },
        },
        room,
      );
      expect(badPatchBenched.ok).toBe(false);

      // 7. Active participant cannot enqueue pending reaction for unowned/benched combatants
      firestoreMocks.deleteDoc.mockClear();
      const badReactUnowned = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'react-unowned-pair',
          kind: 'arena_set_pending_reaction',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2109,
          payload: {
            prompt: {
              ...room.arena.pendingReaction!,
              id: 'forged-react-unowned',
              attackerRefId: 'player-2:p2-mon-a',
              defenderRefId: 'player-spectator:spec-mon-a',
            },
          },
        },
        room,
      );
      expect(badReactUnowned.ok).toBe(false);
      expect(firestoreMocks.deleteDoc).toHaveBeenCalledTimes(1);

      const badReactBatchBenched = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'react-batch-benched',
          kind: 'arena_set_pending_reactions',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2110,
          payload: {
            prompts: [
              {
                ...room.arena.pendingReaction!,
                id: 'forged-react-benched',
                attackerRefId: 'player-1:p1-mon-a',
                defenderRefId: 'player-2:p2-mon-b',
              },
            ],
          },
        },
        room,
      );
      expect(badReactBatchBenched.ok).toBe(false);

      // 8. Active participant cannot enqueue entry ability prompts for unowned combatant or benched target
      const badEntryUnowned = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'entry-unowned-source',
          kind: 'arena_enqueue_entry_ability_prompts',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2111,
          payload: {
            prompts: [
              {
                id: 'entry-forged-1',
                combatantRefId: 'player-2:p2-mon-a',
                pokemonId: 'p2-mon-a',
                combatantName: 'Staryu',
                abilityId: 'intimidate',
                abilityNameIt: 'Prepotenza',
                effectKind: 'intimidate',
                side: 'defender',
                summaryIt: 'Riduce Forza.',
                createdAt: 2111,
              },
            ],
          },
        },
        room,
      );
      expect(badEntryUnowned.ok).toBe(false);

      const badEntryBenchedTarget = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'entry-benched-target',
          kind: 'arena_enqueue_entry_ability_prompts',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2112,
          payload: {
            prompts: [
              {
                id: 'entry-forged-2',
                combatantRefId: 'player-1:p1-mon-a',
                pokemonId: 'p1-mon-a',
                combatantName: 'Sparky',
                abilityId: 'intimidate',
                abilityNameIt: 'Prepotenza',
                effectKind: 'intimidate',
                side: 'attacker',
                targetRefId: 'player-2:p2-mon-b',
                summaryIt: 'Riduce Forza.',
                createdAt: 2112,
              },
            ],
          },
        },
        room,
      );
      expect(badEntryBenchedTarget.ok).toBe(false);

      // 9. Active participant cannot record Ball Fetch for an owned but benched Pokemon
      const badBallFetchBenched = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'bf-benched-owned',
          kind: 'arena_record_ball_fetch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2113,
          payload: { refId: 'player-1:p1-mon-b' },
        },
        room,
      );
      expect(badBallFetchBenched.ok).toBe(false);

      // 10. Active participant cannot Baton Pass switch using a benched outgoingPokemonId
      const badBpOutgoingMismatch = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'bp-outgoing-mismatch',
          kind: 'arena_baton_pass_switch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2114,
          payload: {
            payload: {
              side: 'attacker',
              outgoingPokemonId: 'p1-mon-b',
              incomingPokemonId: 'p1-mon-a',
              incomingRefId: 'player-1:p1-mon-a',
            },
          },
        },
        room,
      );
      expect(badBpOutgoingMismatch.ok).toBe(false);

      // 11. Active ally in multi-battle cannot apply move stat changes when neither attacker nor defender is owned by them
      const multiBattleRoom = makeBattleRoomWithSpectator();
      multiBattleRoom.arena.attackerId = 'player-2:p2-mon-a';
      multiBattleRoom.arena.defenderId = 'player-spectator:spec-mon-a';
      multiBattleRoom.arena.battlefield = {
        ...(multiBattleRoom.arena.battlefield ?? {}),
        terrain: 'none',
        allySideIds: ['player-1:p1-mon-a', 'player-2:p2-mon-a'],
        foeSideIds: ['player-spectator:spec-mon-a'],
      } as BattlefieldState;
      const multiCapture = setupArenaTxCapture(multiBattleRoom);
      const badStatUnownedPair = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'stat-unowned-pair',
          kind: 'arena_apply_move_stat_change',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 2115,
          payload: { side: 'defender', key: 'defense', delta: -2 },
        },
        multiBattleRoom,
      );
      expect(badStatUnownedPair.ok).toBe(false);

      expect(capture.updates).toHaveLength(0);
      expect(multiCapture.updates).toHaveLength(0);
    });

    it('allows legitimate active-participant arena intents and clamps HP, Will, and stat deltas', async () => {
      const room = makeBattleRoomWithSpectator();
      const capture = setupArenaTxCapture(room);

      // 1. arena_set_action_number on own active side succeeds
      const actRes = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'ok-act-1',
          kind: 'arena_set_action_number',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 3001,
          payload: { side: 'attacker', actionNum: 3 },
        },
        room,
      );
      expect(actRes.ok).toBe(true);
      expect(capture.updates.at(-1)).toMatchObject({
        'arena.attackerActionNumber': 3,
      });

      // 2. arena_apply_move_stat_change with allowlisted key clamps delta to [-3, 3]
      const statRes = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'ok-stat-1',
          kind: 'arena_apply_move_stat_change',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 3002,
          payload: { side: 'defender', key: 'defense', delta: -99 },
        },
        room,
      );
      expect(statRes.ok).toBe(true);
      expect(capture.updates.at(-1)?.['arena.defenderModifiers.defense']).toBe(-3);

      // 3. arena_set_pending_reaction with valid prompt succeeds
      const reactSingleRes = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'ok-react-1',
          kind: 'arena_set_pending_reaction',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 3003,
          payload: { prompt: room.arena.pendingReaction },
        },
        room,
      );
      expect(reactSingleRes.ok).toBe(true);

      // 4. arena_set_pending_reactions with valid prompt list succeeds
      const reactMultiRes = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'ok-react-2',
          kind: 'arena_set_pending_reactions',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 3004,
          payload: { prompts: room.arena.pendingReactions },
        },
        room,
      );
      expect(reactMultiRes.ok).toBe(true);

      // 5. arena_enqueue_entry_ability_prompts with valid prompt succeeds
      const entryRes = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'ok-entry-1',
          kind: 'arena_enqueue_entry_ability_prompts',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 3005,
          payload: {
            prompts: [
              {
                id: 'entry-ok-1',
                combatantRefId: 'player-1:p1-mon-a',
                pokemonId: 'p1-mon-a',
                combatantName: 'Sparky',
                abilityId: 'intimidate',
                abilityNameIt: 'Prepotenza',
                effectKind: 'intimidate',
                side: 'attacker',
                summaryIt: 'Riduce Forza avversaria.',
                createdAt: 3005,
              },
            ],
          },
        },
        room,
      );
      expect(entryRes.ok).toBe(true);

      // 6. arena_update_battlefield with ownership-scoped attackerTransform succeeds
      //    while Master-only terrain patch is rejected
      const bfRejected = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'bad-bf-terrain',
          kind: 'arena_update_battlefield',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 3005,
          payload: { patch: { terrain: 'electric' } },
        },
        room,
      );
      expect(bfRejected.ok).toBe(false);

      const bfRes = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'ok-bf-1',
          kind: 'arena_update_battlefield',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 3006,
          payload: {
            patch: {
              attackerTransform: {
                kind: 'terastallize',
                teraType: 'Electric',
              },
              transformsByRefId: {
                'player-1:p1-mon-a': {
                  kind: 'terastallize',
                  teraType: 'Electric',
                },
              },
            },
          },
        },
        room,
      );
      expect(bfRes.ok).toBe(true);

      // 7. arena_baton_pass_switch on own side and own Pokemon succeeds
      const bpRes = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'ok-bp-1',
          kind: 'arena_baton_pass_switch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 3007,
          payload: {
            payload: {
              side: 'attacker',
              outgoingPokemonId: 'p1-mon-a',
              incomingPokemonId: 'p1-mon-b',
              incomingRefId: 'player-1:p1-mon-b',
            },
          },
        },
        room,
      );
      expect(bpRes.ok).toBe(true);

      // 8. arena_record_ball_fetch on own Pokemon succeeds
      const ballFetchRes = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'ok-ball-fetch-1',
          kind: 'arena_record_ball_fetch',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 3008,
          payload: { refId: 'player-1:p1-mon-a' },
        },
        room,
      );
      expect(ballFetchRes.ok).toBe(true);

      // 9. arena_patch_pokemon on active defender succeeds and clamps HP/Will to [0, max]
      const patchRes = await validateAndApplyRoomIntent(
        'SEC-9001',
        {
          id: 'ok-patch-1',
          kind: 'arena_patch_pokemon',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 3009,
          payload: {
            refId: 'player-2:p2-mon-a',
            patch: { currentHp: -50, currentWill: 999, nickname: 'IgnoredHack' },
          },
        },
        room,
      );
      expect(patchRes.ok).toBe(true);
      const lastUpdate = capture.updates.at(-1) as Record<string, unknown>;
      const updatedP2Team = lastUpdate['players.player-2.team'] as PokemonInstance[];
      const patchedStaryu = updatedP2Team.find((m) => m.instanceId === 'p2-mon-a');
      expect(patchedStaryu?.currentHp).toBe(0);
      // Derived maxWill = insight (2) + 3 = 5 (cached maxWill on fixture is ignored/stripped)
      expect(patchedStaryu?.currentWill).toBe(5);
      expect(patchedStaryu?.nickname).toBe('Staryu');
    });

    it('keeps firestore.rules stat modifier key allowlist synchronized with ALLOWED_STAT_MODIFIER_KEYS', () => {
      const statRuleMatch = firestoreRulesText.match(
        /kind != 'arena_apply_move_stat_change'[\s\S]*?payload\.key in \[([\s\S]*?)\]/,
      );
      expect(statRuleMatch).not.toBeNull();
      const rulesKeys = Array.from(statRuleMatch![1].matchAll(/'([^']+)'/g)).map(
        (m) => m[1],
      );
      expect(new Set(rulesKeys)).toEqual(new Set(ALLOWED_STAT_MODIFIER_KEYS));
    });
  });

  describe('Canonical /players subcollection routing for room transactions, restore, and join', () => {
    interface SubcollectionStoreHarness {
      rootDoc: RoomDocument;
      subPlayers: Map<string, RoomPlayerEntry>;
      pendingIntents: Map<string, Partial<RoomIntentDocument>>;
      updatesByPath: Array<{ path: string; fields: Record<string, unknown> }>;
      setsByPath: Array<{ path: string; data: Record<string, unknown> }>;
      deletedPaths: string[];
      resetTracking: () => void;
    }

    function createSubcollectionOnlyRoomHarness(): SubcollectionStoreHarness {
      const fullRoom = makeRoom();
      const p1 = structuredClone(fullRoom.players['player-1']);
      const p2 = structuredClone(fullRoom.players['player-2']);
      const host = structuredClone(fullRoom.players['master-host']);

      // Root room document ONLY contains master-host (non-Master players live ONLY in /players/{id})
      const rootDoc: RoomDocument = {
        ...fullRoom,
        players: {
          'master-host': host,
        },
      };

      const subPlayers = new Map<string, RoomPlayerEntry>([
        ['master-host', structuredClone(host)],
        ['player-1', p1],
        ['player-2', p2],
      ]);
      const pendingIntents = new Map<string, Partial<RoomIntentDocument>>();

      const updatesByPath: Array<{ path: string; fields: Record<string, unknown> }> = [];
      const setsByPath: Array<{ path: string; data: Record<string, unknown> }> = [];
      const deletedPaths: string[] = [];

      const applyDottedFields = (
        target: Record<string, unknown>,
        fields: Record<string, unknown>,
      ): void => {
        for (const [k, v] of Object.entries(fields)) {
          const parts = k.split('.');
          let cur: Record<string, unknown> = target;
          for (let i = 0; i < parts.length - 1; i += 1) {
            const seg = parts[i];
            if (!cur[seg] || typeof cur[seg] !== 'object') {
              cur[seg] = {};
            }
            cur = cur[seg] as Record<string, unknown>;
          }
          cur[parts[parts.length - 1]] = structuredClone(v);
        }
      };

      firestoreMocks.getDocs.mockImplementation(
        async (colOrQuery: { path?: string; type?: string; target?: { path?: string } }) => {
          const targetPath =
            colOrQuery?.type === 'query' ? colOrQuery.target?.path : colOrQuery?.path;
          if (targetPath === 'rooms/SUBC-1001/players') {
            return {
              docs: Array.from(subPlayers.entries()).map(([id, entry]) => ({
                id,
                data: () => structuredClone(entry),
              })),
            };
          }
          if (targetPath === 'rooms/SUBC-1001/intents') {
            return {
              docs: Array.from(pendingIntents.entries()).map(([id, intent]) => ({
                id,
                data: () => structuredClone(intent),
              })),
            };
          }
          return { docs: [] };
        },
      );

      firestoreMocks.runTransaction.mockImplementation(async (_db, cb) => {
        let hasWritten = false;
        const assertReadBeforeWrite = (op: string) => {
          if (hasWritten) {
            throw new Error(
              `Firestore transaction violation: tx.get called after ${op}`,
            );
          }
        };
        return cb({
          get: async (ref: { path: string }) => {
            assertReadBeforeWrite('write');
            if (ref.path === 'rooms/SUBC-1001') {
              return { exists: () => true, data: () => structuredClone(rootDoc) };
            }
            const prefix = 'rooms/SUBC-1001/players/';
            if (ref.path.startsWith(prefix)) {
              const pid = ref.path.slice(prefix.length);
              const entry = subPlayers.get(pid);
              return {
                exists: () => entry !== undefined,
                data: () => (entry ? structuredClone(entry) : undefined),
              };
            }
            if (ref.path.startsWith('rooms/SUBC-1001/intents/')) {
              return { exists: () => true, data: () => ({ status: 'pending' }) };
            }
            return { exists: () => false, data: () => undefined };
          },
          update: (ref: { path: string }, fields: Record<string, unknown>) => {
            hasWritten = true;
            updatesByPath.push({ path: ref.path, fields: structuredClone(fields) });
            const prefix = 'rooms/SUBC-1001/players/';
            if (ref.path === 'rooms/SUBC-1001') {
              applyDottedFields(rootDoc as unknown as Record<string, unknown>, fields);
            } else if (ref.path.startsWith(prefix)) {
              const pid = ref.path.slice(prefix.length);
              const entry = subPlayers.get(pid);
              if (!entry) {
                throw new Error(`Cannot update missing subcollection doc ${ref.path}`);
              }
              applyDottedFields(entry as unknown as Record<string, unknown>, fields);
            }
          },
          set: (ref: { path: string }, data: Record<string, unknown>) => {
            hasWritten = true;
            setsByPath.push({ path: ref.path, data: structuredClone(data) });
            const prefix = 'rooms/SUBC-1001/players/';
            if (ref.path === 'rooms/SUBC-1001') {
              Object.assign(rootDoc, structuredClone(data));
            } else if (ref.path.startsWith(prefix)) {
              const pid = ref.path.slice(prefix.length);
              subPlayers.set(pid, structuredClone(data) as unknown as RoomPlayerEntry);
            }
          },
          delete: (ref: { path: string }) => {
            hasWritten = true;
            deletedPaths.push(ref.path);
            const playersPrefix = 'rooms/SUBC-1001/players/';
            const intentsPrefix = 'rooms/SUBC-1001/intents/';
            if (ref.path.startsWith(playersPrefix)) {
              subPlayers.delete(ref.path.slice(playersPrefix.length));
            } else if (ref.path.startsWith(intentsPrefix)) {
              pendingIntents.delete(ref.path.slice(intentsPrefix.length));
            }
          },
        });
      });

      return {
        rootDoc,
        subPlayers,
        pendingIntents,
        updatesByPath,
        setsByPath,
        deletedPaths,
        resetTracking: () => {
          updatesByPath.length = 0;
          setsByPath.length = 0;
          deletedPaths.length = 0;
        },
      };
    }

    const mockSpeciesMap: Record<string, PokemonSpecies> = {
      pikachu: {
        id: 'pikachu',
        name: 'Pikachu',
        baseHp: 4,
        types: ['Electric'],
      } as unknown as PokemonSpecies,
    };

    it('routes Master rewards, transfers, trades, group rest, edits, and combat hits through /players/{playerId} for subcollection-only players', async () => {
      const h = createSubcollectionOnlyRoomHarness();
      authMocks.authInstance.currentUser = { uid: 'uid-master' };

      // 1. grantRoomGroupRewardTransaction
      const rewardRes = await grantRoomGroupRewardTransaction(
        'SUBC-1001',
        ['player-1', 'player-2'],
        { moneyDelta: 250 },
      );
      expect(rewardRes.affectedCount).toBe(2);
      expect(rewardRes.affectedNames).toEqual(['Ash', 'Misty']);
      expect(h.subPlayers.get('player-1')?.money).toBe(750);
      expect(h.subPlayers.get('player-2')?.money).toBe(450);
      expect(h.updatesByPath.map((u) => u.path).sort()).toEqual([
        'rooms/SUBC-1001/players/player-1',
        'rooms/SUBC-1001/players/player-2',
      ]);
      expect(h.rootDoc.players['player-1']).toBeUndefined();
      expect(h.rootDoc.players['player-2']).toBeUndefined();

      // 2. transferRoomMoneyTransaction
      h.resetTracking();
      const moneyRes = await transferRoomMoneyTransaction(
        'SUBC-1001',
        'player-1',
        'player-2',
        150,
      );
      expect(moneyRes).toEqual({ ok: true, amount: 150 });
      expect(h.subPlayers.get('player-1')?.money).toBe(600);
      expect(h.subPlayers.get('player-2')?.money).toBe(600);
      expect(h.updatesByPath.map((u) => u.path).sort()).toEqual([
        'rooms/SUBC-1001/players/player-1',
        'rooms/SUBC-1001/players/player-2',
      ]);

      // 3. transferRoomItemTransaction
      h.resetTracking();
      const itemRes = await transferRoomItemTransaction(
        'SUBC-1001',
        'player-1',
        'player-2',
        'potion',
        2,
      );
      expect(itemRes).toEqual({ ok: true, qty: 2 });
      expect(h.subPlayers.get('player-1')?.inventory?.potion).toBe(1);
      expect(h.subPlayers.get('player-2')?.inventory?.potion).toBe(3);
      expect(h.updatesByPath.map((u) => u.path).sort()).toEqual([
        'rooms/SUBC-1001/players/player-1',
        'rooms/SUBC-1001/players/player-2',
      ]);

      // 4. tradeRoomPokemonTransaction (using bench Pokémon not currently deployed in Arena)
      h.resetTracking();
      h.subPlayers.get('player-1')!.team.push(makePokemon('p1-bench', 'Eevee'));
      h.subPlayers.get('player-2')!.team.push(makePokemon('p2-bench', 'Psyduck'));
      const tradeRes = await tradeRoomPokemonTransaction(
        'SUBC-1001',
        'player-1',
        'p1-bench',
        'player-2',
        'p2-bench',
        mockSpeciesMap,
      );
      expect(tradeRes.ok).toBe(true);
      expect(h.subPlayers.get('player-1')?.team.map((m) => m.instanceId)).toEqual([
        'p1-mon-a',
        'p2-bench',
      ]);
      expect(h.subPlayers.get('player-2')?.team.map((m) => m.instanceId)).toEqual([
        'p2-mon-a',
        'p1-bench',
      ]);
      expect(h.updatesByPath.map((u) => u.path).sort()).toEqual([
        'rooms/SUBC-1001/players/player-1',
        'rooms/SUBC-1001/players/player-2',
      ]);

      // 5. runRoomGroupRestTransaction
      h.resetTracking();
      h.subPlayers.get('player-1')!.team[0].currentHp = 2;
      const restRes = await runRoomGroupRestTransaction(
        'SUBC-1001',
        ['player-1', 'player-2'],
        mockSpeciesMap,
        'videogame',
      );
      expect(restRes.affectedCount).toBe(2);
      expect(h.subPlayers.get('player-1')!.team[0].currentHp).toBeGreaterThan(2);
      expect(h.updatesByPath.map((u) => u.path).sort()).toEqual([
        'rooms/SUBC-1001/players/player-1',
        'rooms/SUBC-1001/players/player-2',
      ]);

      // 6. masterUpdateRoomPlayerTrainerTransaction & masterUpdateRoomPlayerPokemonTransaction
      h.resetTracking();
      const trainerRes = await masterUpdateRoomPlayerTrainerTransaction(
        'SUBC-1001',
        'player-1',
        { money: 999 },
      );
      expect(trainerRes.ok).toBe(true);
      expect(h.subPlayers.get('player-1')?.money).toBe(999);
      expect(
        h.updatesByPath.some((u) => u.path === 'rooms/SUBC-1001/players/player-1'),
      ).toBe(true);

      h.resetTracking();
      const pokeRes = await masterUpdateRoomPlayerPokemonTransaction(
        'SUBC-1001',
        'player-1',
        'p1-mon-a',
        { nickname: 'RenamedMon' },
        'team',
      );
      expect(pokeRes.ok).toBe(true);
      expect(h.subPlayers.get('player-1')?.team[0].nickname).toBe('RenamedMon');
      expect(
        h.updatesByPath.some((u) => u.path === 'rooms/SUBC-1001/players/player-1'),
      ).toBe(true);

      // 7. claimRoomCapturedWildTransaction splits player fields -> /players/player-1 and wildRoster -> root
      h.resetTracking();
      h.rootDoc.liveBattle = {
        ...h.rootDoc.liveBattle,
        captureResult: {
          parameters: {
            ball: { id: 'poke-ball', nameIt: 'Poké Ball', baseDice: 4, descriptionIt: '' },
            requiredSuccesses: 2,
            sealDice: 4,
            hpBonus: 0,
            statusBonus: 0,
            bonusSuccesses: 0,
            faintedPenalty: false,
            uncatchable: false,
            neededRollSuccesses: 2,
            probability: 0.5,
            formulaText: '',
          },
          roll: { dice: [6, 6, 1, 1], successes: 2, diceCount: 4 },
          totalSuccesses: 2,
          outcome: 'caught',
          ballDestroyed: false,
          summaryText: 'Caught!',
          caughtPokemon: h.rootDoc.wildRoster[0],
          capturedWildInstanceId: 'wild-1',
          capturedWildRefId: 'wild:wild-1',
        },
      };
      const claimRes = await claimRoomCapturedWildTransaction('SUBC-1001', 'player-1');
      expect(claimRes.ok).toBe(true);
      expect(h.subPlayers.get('player-1')?.team.some((m) => m.instanceId === 'wild-1')).toBe(
        true,
      );
      expect(h.rootDoc.wildRoster).toHaveLength(0);
      expect(h.updatesByPath.map((u) => u.path).sort()).toEqual([
        'rooms/SUBC-1001',
        'rooms/SUBC-1001/players/player-1',
      ]);
      const rootClaimUpdate = h.updatesByPath.find((u) => u.path === 'rooms/SUBC-1001');
      expect(
        Object.keys(rootClaimUpdate?.fields ?? {}).some((k) =>
          k.startsWith('players.player-1'),
        ),
      ).toBe(false);

      // 8. commitRoomCombatHitResolutionTransaction discovers subcollection-only players via getDocs
      h.resetTracking();
      const targetMon = structuredClone(h.subPlayers.get('player-2')!.team[0]);
      targetMon.currentHp = 3;
      const hitRes = await commitRoomCombatHitResolutionTransaction('SUBC-1001', {
        defenderPokemon: targetMon,
      });
      expect(hitRes).not.toBeNull();
      expect(h.subPlayers.get('player-2')!.team[0].currentHp).toBe(3);
      expect(h.updatesByPath.map((u) => u.path).sort()).toEqual([
        'rooms/SUBC-1001',
        'rooms/SUBC-1001/players/player-2',
      ]);
    });

    it('restoreRoomFromSnapshotTransaction reconciles /players and pending /intents atomically, preserves live authUid for retained players, keeps snapshot-only players on root until join, and prevents edit reversion', async () => {
      const h = createSubcollectionOnlyRoomHarness();
      h.subPlayers.set('player-stale', {
        ...structuredClone(h.subPlayers.get('player-2')!),
        playerId: 'player-stale',
        authUid: 'uid-stale',
        trainerName: 'Gary',
      });
      // Stale unbound subcollection doc for an offline player in snapshot should be removed
      h.subPlayers.set('player-offline', {
        ...structuredClone(h.subPlayers.get('player-2')!),
        playerId: 'player-offline',
        authUid: undefined,
        trainerName: 'Brock Stale Sub',
      });
      // Pre-restore pending intents (plus one non-pending intent that should be ignored)
      h.pendingIntents.set('int-pre-1', {
        id: 'int-pre-1',
        kind: 'map_ping',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 2000,
      });
      h.pendingIntents.set('int-pre-2', {
        id: 'int-pre-2',
        kind: 'transfer_money',
        playerId: 'player-2',
        authUid: 'uid-player-2',
        status: 'pending',
        createdAt: 2001,
      });
      h.pendingIntents.set('int-completed', {
        id: 'int-completed',
        kind: 'map_ping',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'applied' as unknown as 'pending',
        createdAt: 1999,
      });

      const prevP1PatchId = h.subPlayers.get('player-1')!.lastPatchId;
      const snapshot: LiveRoomCampaignSnapshot = {
        format: 'pokerole-live-room-snapshot',
        version: '3.0',
        exportedAt: 9000,
        sourceRoomCode: 'SUBC-1001',
        roomData: {
          defenseMode: 'videogame',
          weather: 'none',
          wildRoster: [],
          campaignJournal: { pinnedSummary: '', objectives: [], entries: [], updatedAt: 9000 },
          extendedCheck: null,
          activeContest: null,
          combatLog: [],
          players: {
            'master-host': {
              ...structuredClone(h.subPlayers.get('master-host')!),
              authUid: 'uid-forged-master-from-json',
              trainerName: 'Prof. Oak Restored',
            },
            'player-1': {
              ...structuredClone(h.subPlayers.get('player-1')!),
              authUid: 'uid-forged-player1-from-json',
              trainerName: 'Ash Restored',
              money: 120,
              inventory: { potion: 9 },
            },
            'player-offline': {
              ...structuredClone(h.subPlayers.get('player-2')!),
              playerId: 'player-offline',
              authUid: 'uid-forged-offline-from-json',
              trainerName: 'Brock Restored',
              money: 750,
            },
          },
        },
      };

      const res = await restoreRoomFromSnapshotTransaction('SUBC-1001', snapshot);
      expect(res.ok).toBe(true);
      expect(res.playersRestoredCount).toBe(3);

      // 1. Host and retained bound player-1 are overwritten in /players/{pid} with live authUid preserved
      const restoredHost = h.subPlayers.get('master-host');
      expect(restoredHost?.trainerName).toBe('Prof. Oak Restored');
      expect(restoredHost?.authUid).toBe('uid-master');

      const restoredP1 = h.subPlayers.get('player-1');
      expect(restoredP1?.trainerName).toBe('Ash Restored');
      expect(restoredP1?.money).toBe(120);
      expect(restoredP1?.inventory).toEqual({ potion: 9 });
      expect(restoredP1?.authUid).toBe('uid-player-1');
      expect(restoredP1?.lastPatchId).not.toBe(prevP1PatchId);

      // 2. Snapshot-only player without live authUid stays on root without authUid and has NO subcollection doc
      expect(h.subPlayers.has('player-offline')).toBe(false);
      expect(h.rootDoc.players['player-offline']?.trainerName).toBe('Brock Restored');
      expect(h.rootDoc.players['player-offline']?.money).toBe(750);
      expect('authUid' in (h.rootDoc.players['player-offline'] ?? {})).toBe(false);

      // 3. Removed players and stale unbound subcollection docs + pending intents are deleted atomically
      expect(h.subPlayers.has('player-2')).toBe(false);
      expect(h.subPlayers.has('player-stale')).toBe(false);
      expect(h.pendingIntents.has('int-pre-1')).toBe(false);
      expect(h.pendingIntents.has('int-pre-2')).toBe(false);
      expect(h.pendingIntents.has('int-completed')).toBe(true);
      expect(h.deletedPaths.sort()).toEqual([
        'rooms/SUBC-1001/intents/int-pre-1',
        'rooms/SUBC-1001/intents/int-pre-2',
        'rooms/SUBC-1001/players/player-2',
        'rooms/SUBC-1001/players/player-offline',
        'rooms/SUBC-1001/players/player-stale',
      ]);

      // 4. Retained player subsequent syncPlayerEntry and updateOwnPlayerEntryTransaction do not revert restored fields
      authMocks.authInstance.currentUser = { uid: 'uid-player-1' };
      firestoreMocks.updateDoc.mockImplementationOnce(
        async (ref: { path: string }, fields: Record<string, unknown>) => {
          expect(ref.path).toBe('rooms/SUBC-1001/players/player-1');
          const cur = h.subPlayers.get('player-1')!;
          Object.assign(cur, fields);
        },
      );
      await syncPlayerEntry(
        'SUBC-1001',
        { ...structuredClone(restoredP1!), money: 145, lastPatchId: 'p1-after-restore-edit' },
        restoredP1!,
      );
      expect(h.subPlayers.get('player-1')?.money).toBe(145);
      expect(h.subPlayers.get('player-1')?.trainerName).toBe('Ash Restored');
      expect(h.subPlayers.get('player-1')?.inventory).toEqual({ potion: 9 });
      expect(h.subPlayers.get('player-1')?.authUid).toBe('uid-player-1');

      const ownTxRes = await updateOwnPlayerEntryTransaction(
        'SUBC-1001',
        'player-1',
        (entry) => ({
          nextPlayer: {
            ...entry,
            money: (entry.money ?? 0) + 5,
            updatedAt: 10000,
          },
          result: { ok: true, trainerName: entry.trainerName },
        }),
      );
      expect(ownTxRes?.ok).toBe(true);
      expect(ownTxRes?.trainerName).toBe('Ash Restored');
      expect(h.subPlayers.get('player-1')?.money).toBe(150);
      expect(h.subPlayers.get('player-1')?.trainerName).toBe('Ash Restored');
      expect(h.subPlayers.get('player-1')?.inventory).toEqual({ potion: 9 });

      // 5. Snapshot-only player can later joinLiveRoom and claim their seat in /players/{playerId}
      h.resetTracking();
      authMocks.authInstance.currentUser = { uid: 'uid-offline-rejoined' };
      const joinRes = await joinLiveRoom({
        roomCode: 'SUBC-1001',
        playerId: 'player-offline',
        trainerName: 'Brock Restored',
        trainerRank: 'rookie',
      });
      expect(joinRes.ok).toBe(true);
      expect(h.subPlayers.get('player-offline')?.authUid).toBe('uid-offline-rejoined');
      expect(h.subPlayers.get('player-offline')?.role).toBe('player');
      expect(h.subPlayers.get('player-offline')?.money).toBe(750);
      expect(h.setsByPath.map((s) => s.path)).toEqual([
        'rooms/SUBC-1001/players/player-offline',
      ]);
      expect(h.updatesByPath).toHaveLength(1);
      expect(h.updatesByPath[0].path).toBe('rooms/SUBC-1001');
      expect(Object.keys(h.updatesByPath[0].fields).sort()).toEqual([
        'playerIds',
        'updatedAt',
      ]);
      expect(h.updatesByPath[0].fields.playerIds).toContain('player-offline');
    });

    it('joinLiveRoom detects trainer name conflicts for subcollection-only players and supports seat reclaim after releaseRoomPlayerSeatTransaction', async () => {
      const h = createSubcollectionOnlyRoomHarness();

      // 1. Another device trying to join with subcollection-only player-1's name is rejected
      authMocks.authInstance.currentUser = { uid: 'uid-intruder' };
      await expect(
        joinLiveRoom({
          roomCode: 'SUBC-1001',
          playerId: 'player-intruder',
          trainerName: 'ash',
          trainerRank: 'rookie',
        }),
      ).rejects.toThrow(PLAYER_AUTH_MISMATCH_ERROR);

      // 2. Same device joining with a new playerId and matching trainer name gets nameConflict prompt
      authMocks.authInstance.currentUser = { uid: 'uid-player-1' };
      const conflictRes = await joinLiveRoom({
        roomCode: 'SUBC-1001',
        playerId: 'player-new-browser',
        trainerName: 'Ash',
        trainerRank: 'rookie',
      });
      expect(conflictRes.ok).toBe(false);
      if (!conflictRes.ok) {
        expect(conflictRes.nameConflict.existingPlayerId).toBe('player-1');
      }

      // 3. Master releases subcollection-only player-1 seat without touching root.players['player-1']
      h.resetTracking();
      authMocks.authInstance.currentUser = { uid: 'uid-master' };
      const releaseRes = await releaseRoomPlayerSeatTransaction(
        'SUBC-1001',
        'player-1',
      );
      expect(releaseRes.ok).toBe(true);
      expect(h.subPlayers.get('player-1')?.authUid).toBeNull();
      expect(h.updatesByPath.map((u) => u.path)).toEqual([
        'rooms/SUBC-1001/players/player-1',
      ]);
      expect(h.rootDoc.players['player-1']).toBeUndefined();

      // 4. New device joining without confirmation gets nameConflict for the unbound seat
      h.resetTracking();
      authMocks.authInstance.currentUser = { uid: 'uid-new-device' };
      const unboundConflictRes = await joinLiveRoom({
        roomCode: 'SUBC-1001',
        playerId: 'player-new-device',
        trainerName: 'Ash',
        trainerRank: 'rookie',
      });
      expect(unboundConflictRes.ok).toBe(false);
      if (!unboundConflictRes.ok) {
        expect(unboundConflictRes.nameConflict.existingPlayerId).toBe('player-1');
      }
      expect(h.updatesByPath).toHaveLength(0);
      expect(h.setsByPath).toHaveLength(0);

      // 5. New device can now reclaim player-1 with confirmReclaimExistingName: true
      //    via Master-mediated reclaim_player_seat intent (no direct non-Master tx.update on unbound seat)
      //    while preserving saved progress
      const subP1BeforeReclaim = h.subPlayers.get('player-1')!;
      subP1BeforeReclaim.money = 1250;
      subP1BeforeReclaim.badges = 3;
      subP1BeforeReclaim.pcBox = [makePokemon('p1-box-saved', 'Eevee')];
      h.resetTracking();

      const submittedIntents: Array<{ path: string; data: Record<string, unknown> }> = [];
      firestoreMocks.setDoc.mockImplementation(
        async (ref: { path: string }, data: Record<string, unknown>) => {
          submittedIntents.push({ path: ref.path, data: structuredClone(data) });
        },
      );
      firestoreMocks.onSnapshot.mockImplementation(
        (
          ref: { path: string },
          onNext: (snap: { exists: () => boolean; data: () => unknown }) => void,
        ) => {
          queueMicrotask(async () => {
            const latestIntent = submittedIntents[submittedIntents.length - 1]?.data as
              | unknown as RoomIntentDocument | undefined;
            if (latestIntent && ref.path === 'rooms/SUBC-1001/players/player-1') {
              const prevUid = authMocks.authInstance.currentUser;
              authMocks.authInstance.currentUser = { uid: 'uid-master' };
              const applyRes = await validateAndApplyRoomIntent(
                'SUBC-1001',
                latestIntent,
                h.rootDoc,
              );
              authMocks.authInstance.currentUser = prevUid;
              expect(applyRes.ok).toBe(true);
              const bound = h.subPlayers.get('player-1');
              onNext({
                exists: () => bound !== undefined,
                data: () => (bound ? structuredClone(bound) : undefined),
              });
            }
          });
          return () => {};
        },
      );

      const reclaimRes = await joinLiveRoom({
        roomCode: 'SUBC-1001',
        playerId: 'player-new-device',
        trainerName: 'Ash',
        trainerRank: 'rookie',
        confirmReclaimExistingName: true,
      });
      expect(reclaimRes.ok).toBe(true);
      if (reclaimRes.ok) {
        expect(reclaimRes.playerId).toBe('player-1');
        expect(reclaimRes.role).toBe('player');
        expect(reclaimRes.roomDoc.players['player-1']?.money).toBe(1250);
        expect(reclaimRes.roomDoc.players['player-1']?.badges).toBe(3);
      }
      expect(submittedIntents).toHaveLength(1);
      expect(submittedIntents[0].data.kind).toBe('reclaim_player_seat');
      expect(submittedIntents[0].data.playerId).toBe('player-1');
      expect(submittedIntents[0].data.authUid).toBe('uid-new-device');
      expect(submittedIntents[0].data.payload).toEqual({ trainerName: 'Ash' });
      expect(h.setsByPath).toHaveLength(0);
      const subUpdates = h.updatesByPath.filter(
        (u) => u.path === 'rooms/SUBC-1001/players/player-1',
      );
      const rootUpdates = h.updatesByPath.filter(
        (u) => u.path === 'rooms/SUBC-1001',
      );
      expect(subUpdates).toHaveLength(2);
      expect(subUpdates[0].fields.authUid).toBe('uid-new-device');
      expect(subUpdates[1].fields.authUid).toBeUndefined();
      // Root update (if any) only synchronizes playerIds + updatedAt, never players.*
      for (const rootUpd of rootUpdates) {
        expect(Object.keys(rootUpd.fields).sort()).toEqual([
          'playerIds',
          'updatedAt',
        ]);
      }
      expect(h.subPlayers.get('player-1')?.authUid).toBe('uid-new-device');
      expect(h.subPlayers.get('player-1')?.money).toBe(1250);
      expect(h.subPlayers.get('player-1')?.badges).toBe(3);
      expect(h.subPlayers.get('player-1')?.team.map((m) => m.instanceId)).toEqual([
        'p1-mon-a',
      ]);
      expect(h.subPlayers.get('player-1')?.pcBox?.map((m) => m.instanceId)).toEqual([
        'p1-box-saved',
      ]);
      expect(h.rootDoc.players['player-1']).toBeUndefined();
    });

    it('supports same-UID reclaim of a released plr_<uid> seat, cross-seat reclaim when another UID owns plr_<uid>, and blocks duplicate claims', async () => {
      const h = createSubcollectionOnlyRoomHarness();
      const modernUid = 'uid-player-modern';
      const modernPlayerId = buildUidBoundPlayerId(modernUid);

      // Seed a modern UID-bound player seat in /players/plr_<uid> with saved progress
      h.subPlayers.set(modernPlayerId, {
        playerId: modernPlayerId,
        authUid: modernUid,
        trainerName: 'Red',
        trainerRank: 'rookie',
        role: 'player',
        team: [makePokemon('red-mon-1', 'Charmander')],
        pcBox: [makePokemon('red-box-1', 'Bulbasaur')],
        inventory: { potion: 4 },
        money: 900,
        badges: 2,
        joinedAt: 1010,
        updatedAt: 1010,
        lastPatchId: 'red-init',
      });

      // 1. Master releases plr_<uid> -> authUid becomes null while subcollection doc stays intact
      authMocks.authInstance.currentUser = { uid: 'uid-master' };
      const releaseRes = await releaseRoomPlayerSeatTransaction(
        'SUBC-1001',
        modernPlayerId,
      );
      expect(releaseRes.ok).toBe(true);
      expect(h.subPlayers.get(modernPlayerId)?.authUid).toBeNull();

      // 2. Same UID rejoins released plr_<uid>: routes to reclaim_player_seat intent + Master bindRoomPlayerSeatTransaction
      h.resetTracking();
      const submittedIntents: Array<{ path: string; data: Record<string, unknown> }> = [];
      firestoreMocks.setDoc.mockImplementation(
        async (ref: { path: string }, data: Record<string, unknown>) => {
          submittedIntents.push({ path: ref.path, data: structuredClone(data) });
        },
      );
      firestoreMocks.onSnapshot.mockImplementation(
        (
          ref: { path: string },
          onNext: (snap: { exists: () => boolean; data: () => unknown }) => void,
        ) => {
          queueMicrotask(async () => {
            const latestIntent = submittedIntents[submittedIntents.length - 1]?.data as
              | unknown as RoomIntentDocument | undefined;
            if (
              latestIntent &&
              ref.path === `rooms/SUBC-1001/players/${latestIntent.playerId}`
            ) {
              const prevUid = authMocks.authInstance.currentUser;
              authMocks.authInstance.currentUser = { uid: 'uid-master' };
              const bindRes = await bindRoomPlayerSeatTransaction(
                'SUBC-1001',
                latestIntent.playerId,
                latestIntent.authUid,
                {
                  expectedTrainerName:
                    typeof latestIntent.payload?.trainerName === 'string'
                      ? latestIntent.payload.trainerName
                      : undefined,
                },
              );
              authMocks.authInstance.currentUser = prevUid;
              expect(bindRes.ok).toBe(true);
              const bound = h.subPlayers.get(latestIntent.playerId);
              onNext({
                exists: () => bound !== undefined,
                data: () => (bound ? structuredClone(bound) : undefined),
              });
            }
          });
          return () => {};
        },
      );

      authMocks.authInstance.currentUser = { uid: modernUid };
      const sameUidRejoin = await joinLiveRoom({
        roomCode: 'SUBC-1001',
        playerId: modernPlayerId,
        trainerName: 'Red',
        trainerRank: 'rookie',
      });
      expect(sameUidRejoin.ok).toBe(true);
      if (sameUidRejoin.ok) {
        expect(sameUidRejoin.playerId).toBe(modernPlayerId);
        expect(sameUidRejoin.role).toBe('player');
        expect(sameUidRejoin.roomDoc.players[modernPlayerId]?.authUid).toBe(modernUid);
        expect(sameUidRejoin.roomDoc.players[modernPlayerId]?.money).toBe(900);
        expect(sameUidRejoin.roomDoc.players[modernPlayerId]?.badges).toBe(2);
      }
      expect(submittedIntents).toHaveLength(1);
      expect(submittedIntents[0].data.kind).toBe('reclaim_player_seat');
      expect(submittedIntents[0].data.playerId).toBe(modernPlayerId);
      expect(submittedIntents[0].data.authUid).toBe(modernUid);
      expect(submittedIntents[0].data.payload).toEqual({ trainerName: 'Red' });
      expect(h.subPlayers.get(modernPlayerId)?.authUid).toBe(modernUid);
      expect(h.subPlayers.get(modernPlayerId)?.team.map((m) => m.instanceId)).toEqual([
        'red-mon-1',
      ]);
      expect(h.subPlayers.get(modernPlayerId)?.pcBox?.map((m) => m.instanceId)).toEqual([
        'red-box-1',
      ]);

      // 3. Active owner of plr_<uid> trying to reclaim another unbound seat is rejected before submitting any intent
      authMocks.authInstance.currentUser = { uid: 'uid-master' };
      const releaseP1 = await releaseRoomPlayerSeatTransaction('SUBC-1001', 'player-1');
      expect(releaseP1.ok).toBe(true);
      submittedIntents.length = 0;

      authMocks.authInstance.currentUser = { uid: modernUid };
      await expect(
        joinLiveRoom({
          roomCode: 'SUBC-1001',
          playerId: modernPlayerId,
          trainerName: 'Ash',
          trainerRank: 'rookie',
          confirmReclaimExistingName: true,
        }),
      ).rejects.toThrow(SEAT_RECLAIM_DUPLICATE_SEAT_ERROR);
      expect(submittedIntents).toHaveLength(0);

      // 4. If another UID claims plr_<uid>, original UID can still explicitly reclaim another unbound seat by name
      h.subPlayers.get(modernPlayerId)!.authUid = 'uid-other-device';
      submittedIntents.length = 0;

      const crossSeatReclaim = await joinLiveRoom({
        roomCode: 'SUBC-1001',
        playerId: modernPlayerId,
        trainerName: 'Ash',
        trainerRank: 'rookie',
        confirmReclaimExistingName: true,
      });
      expect(crossSeatReclaim.ok).toBe(true);
      if (crossSeatReclaim.ok) {
        expect(crossSeatReclaim.playerId).toBe('player-1');
        expect(crossSeatReclaim.role).toBe('player');
        expect(crossSeatReclaim.roomDoc.players['player-1']?.authUid).toBe(modernUid);
      }
      expect(submittedIntents).toHaveLength(1);
      expect(submittedIntents[0].data.kind).toBe('reclaim_player_seat');
      expect(submittedIntents[0].data.playerId).toBe('player-1');
      expect(submittedIntents[0].data.authUid).toBe(modernUid);
      expect(h.subPlayers.get(modernPlayerId)?.authUid).toBe('uid-other-device');

      // 5. Static check on firestore.rules: isUnboundSeatReclaimIntent checks active ownership rather than !exists
      expect(firestoreRulesText).toContain('function hasActiveUidBoundPlayerSeat()');
      expect(firestoreRulesText).toContain('&& !hasActiveUidBoundPlayerSeat()');
    });

    it('releaseRoomPlayerSeatTransaction preserves fresher subcollection data for legacy dual-stored players and migrates root-only legacy players via tx.set', async () => {
      const h = createSubcollectionOnlyRoomHarness();

      // Legacy player-1 exists in BOTH root (stale data) and subcollection (fresher data)
      const staleRootP1 = structuredClone(h.subPlayers.get('player-1')!);
      staleRootP1.money = 100;
      staleRootP1.badges = 0;
      staleRootP1.team = [];
      h.rootDoc.players['player-1'] = staleRootP1;

      const freshSubP1 = h.subPlayers.get('player-1')!;
      freshSubP1.money = 950;
      freshSubP1.badges = 4;
      freshSubP1.team = [makePokemon('p1-fresh-mon', 'Raichu')];

      // Legacy player-legacy exists ONLY in root (not yet in subcollection)
      h.rootDoc.players['player-legacy'] = {
        playerId: 'player-legacy',
        authUid: 'uid-legacy',
        trainerName: 'Brock',
        trainerRank: 'rookie',
        role: 'player',
        team: [makePokemon('legacy-onix', 'Onix')],
        pcBox: [],
        inventory: { potion: 2 },
        money: 400,
        joinedAt: 1005,
        updatedAt: 1005,
        lastPatchId: 'legacy-init',
      };

      // 1. Release dual-stored player-1: tx.update on both root and subcollection, no tx.set, fresher subcollection fields intact
      h.resetTracking();
      authMocks.authInstance.currentUser = { uid: 'uid-master' };
      const dualRes = await releaseRoomPlayerSeatTransaction('SUBC-1001', 'player-1');
      expect(dualRes.ok).toBe(true);
      expect(h.setsByPath).toHaveLength(0);
      expect(h.updatesByPath.map((u) => u.path)).toEqual([
        'rooms/SUBC-1001',
        'rooms/SUBC-1001/players/player-1',
      ]);
      expect(h.rootDoc.players['player-1']?.authUid).toBeNull();
      expect(h.subPlayers.get('player-1')?.authUid).toBeNull();
      expect(h.subPlayers.get('player-1')?.money).toBe(950);
      expect(h.subPlayers.get('player-1')?.badges).toBe(4);
      expect(h.subPlayers.get('player-1')?.team.map((m) => m.instanceId)).toEqual([
        'p1-fresh-mon',
      ]);

      // 2. Release root-only legacy player: updates root AND migrates to subcollection via tx.set with authUid: null
      h.resetTracking();
      const rootOnlyRes = await releaseRoomPlayerSeatTransaction(
        'SUBC-1001',
        'player-legacy',
      );
      expect(rootOnlyRes.ok).toBe(true);
      expect(h.updatesByPath.map((u) => u.path)).toEqual(['rooms/SUBC-1001']);
      expect(h.setsByPath.map((s) => s.path)).toEqual([
        'rooms/SUBC-1001/players/player-legacy',
      ]);
      expect(h.rootDoc.players['player-legacy']?.authUid).toBeNull();
      expect(h.subPlayers.get('player-legacy')?.authUid).toBeNull();
      expect(h.subPlayers.get('player-legacy')?.trainerName).toBe('Brock');
      expect(h.subPlayers.get('player-legacy')?.team.map((m) => m.instanceId)).toEqual([
        'legacy-onix',
      ]);
    });

    it('validateAndApplyRoomIntent handles swap_team_with_pc_box atomically, realigning active Arena and updating player subcollection', async () => {
      const h = createSubcollectionOnlyRoomHarness();
      const subP1 = h.subPlayers.get('player-1')!;
      const pcMon = makePokemon('p1-box-b', 'Eevee');
      subP1.pcBox = [pcMon];
      h.rootDoc.arena.battleStatus = 'active';
      h.rootDoc.arena.attackerId = 'player-1:p1-mon-a';
      h.rootDoc.arena.battlefield = {
        ...(h.rootDoc.arena.battlefield ?? {}),
        terrain: 'none',
        allySideIds: ['player-1:p1-mon-a'],
        foeSideIds: ['player-2:p2-mon-a'],
      } as BattlefieldState;
      h.resetTracking();

      const intent: RoomIntentDocument = {
        id: 'intent-swap-arena-1',
        kind: 'swap_team_with_pc_box',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        payload: {
          teamInstanceId: 'p1-mon-a',
          pcBoxInstanceId: 'p1-box-b',
        },
        createdAt: 2000,
      };

      const hydratedRoomDoc: RoomDocument = {
        ...h.rootDoc,
        players: Object.fromEntries(h.subPlayers),
      };
      const applied = await validateAndApplyRoomIntent(
        'SUBC-1001',
        intent,
        hydratedRoomDoc,
      );
      expect(applied.ok).toBe(true);
      expect(h.rootDoc.arena.attackerId).toBe('player-1:p1-box-b');
      expect(h.rootDoc.arena.battlefield?.allySideIds).toContain('player-1:p1-box-b');
      expect(h.subPlayers.get('player-1')?.team.map((p) => p.instanceId)).toEqual([
        'p1-box-b',
      ]);
      expect(h.subPlayers.get('player-1')?.pcBox?.map((p) => p.instanceId)).toEqual([
        'p1-mon-a',
      ]);
      expect(h.deletedPaths).toContain('rooms/SUBC-1001/intents/intent-swap-arena-1');

      // Invalid payload is rejected without mutating player or arena
      h.resetTracking();
      const invalidRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          ...intent,
          id: 'intent-swap-invalid',
          payload: { teamInstanceId: '', pcBoxInstanceId: 'p1-box-b' },
        },
        hydratedRoomDoc,
      );
      expect(invalidRes.ok).toBe(false);
      expect(invalidRes.reason).toContain('Parametri scambio');
    });

    it('joinLiveRoom reuses existing UID-bound seat on subsequent joins and direct syncPlayerEntry targets UID-bound doc', async () => {
      const h = createSubcollectionOnlyRoomHarness();
      const newUid = 'uid-player-uidbound';
      const expectedId = buildUidBoundPlayerId(newUid);
      authMocks.authInstance.currentUser = { uid: newUid };

      // 1. First join creates the UID-bound player doc
      const firstJoin = await joinLiveRoom({
        roomCode: 'SUBC-1001',
        playerId: 'random-local-id-1',
        trainerName: 'Dawn',
        trainerRank: 'rookie',
      });
      expect(firstJoin.ok).toBe(true);
      if (firstJoin.ok) {
        expect(firstJoin.playerId).toBe(expectedId);
        expect(firstJoin.role).toBe('player');
      }
      expect(h.subPlayers.has(expectedId)).toBe(true);
      expect(h.setsByPath.map((s) => s.path)).toEqual([
        `rooms/SUBC-1001/players/${expectedId}`,
      ]);

      // 2. Subsequent join from same UID with a different random local playerId reconnects via tx.update without creating a duplicate doc
      h.resetTracking();
      const secondJoin = await joinLiveRoom({
        roomCode: 'SUBC-1001',
        playerId: 'random-local-id-2',
        trainerName: 'Dawn',
        trainerRank: 'rookie',
      });
      expect(secondJoin.ok).toBe(true);
      if (secondJoin.ok) {
        expect(secondJoin.playerId).toBe(expectedId);
      }
      expect(h.setsByPath).toHaveLength(0);
      expect(h.updatesByPath.map((u) => u.path)).toEqual([
        `rooms/SUBC-1001/players/${expectedId}`,
      ]);

      // 3. Direct sheet sync targets the UID-bound player doc with only allowed mutable fields
      const createdEntry = h.subPlayers.get(expectedId)!;
      const updatedEntry: RoomPlayerEntry = {
        ...createdEntry,
        trainerName: 'Dawn Updated',
        money: 950,
        updatedAt: createdEntry.updatedAt + 100,
        lastPatchId: 'patch-uid-sync',
      };
      firestoreMocks.updateDoc.mockResolvedValueOnce(undefined);
      await syncPlayerEntry('SUBC-1001', updatedEntry, createdEntry);
      expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
      const [syncRef, syncFields] = firestoreMocks.updateDoc.mock.calls[0] as [
        { path: string },
        Record<string, unknown>,
      ];
      expect(syncRef.path).toBe(`rooms/SUBC-1001/players/${expectedId}`);
      expect(syncFields.trainerName).toBe('Dawn Updated');
      expect(syncFields.money).toBe(950);
      expect('joinedAt' in syncFields).toBe(false);
      expect('playerId' in syncFields).toBe(false);
      expect('authUid' in syncFields).toBe(false);
      expect('role' in syncFields).toBe(false);
    });

    it('hardens /rooms/{roomCode}/players/{playerId} in firestore.rules with UID-bound create, allowlists, joinedAt immutability, schema bounds, and lockManualPokedexAdd guard', () => {
      const playersBlock = firestoreRulesText.slice(
        firestoreRulesText.indexOf('match /players/{playerId}'),
        firestoreRulesText.indexOf('function arenaMapHasNoMasterBattleOptions'),
      );
      expect(playersBlock).toContain('function isUidBoundPlayerId(pid)');
      expect(playersBlock).toContain("pid == 'plr_' + request.auth.uid");
      expect(playersBlock).toContain('function isLegacyRootPlayerSelfMigration(pid)');
      expect(playersBlock).toContain('function isManualPokedexAddLocked()');
      expect(playersBlock).toContain('parentRoomData().arena.lockManualPokedexAdd == true');
      expect(playersBlock).toContain('function validPlayerSchemaBounds(data)');
      expect(playersBlock).toContain('request.resource.data.keys().hasOnly(');
      expect(playersBlock).toContain('request.resource.data.diff(resource.data).affectedKeys().hasOnly(');
      expect(playersBlock).toContain('request.resource.data.joinedAt == resource.data.joinedAt');
      expect(playersBlock).toContain("affectedKeys().hasAny([\n                'pokedex',\n                'eggs'\n              ])");
    });

    it('hardens mediated room intents (contest_intro, contest_appeal, extended_check_contribution, map_ping) by clamping numeric bounds and enforcing sender identity', async () => {
      const h = createSubcollectionOnlyRoomHarness();
      const subP1 = h.subPlayers.get('player-1')!;
      subP1.trainerName = 'Alice';
      subP1.team = [makePokemon('p1-mon-a', 'Sparky')];

      // 0. Engine-level defensive caps: rollDicePool caps at MAX_DICE_POOL, contest bonusDice clamps to [-10, 10]
      const cappedPool = rollDicePool(500, () => 0.9);
      expect(cappedPool.diceCount).toBe(MAX_DICE_POOL);
      expect(cappedPool.dice).toHaveLength(MAX_DICE_POOL);

      const baseContest = createContestState({
        title: 'Gara di Cuoripoli',
        category: 'beauty',
        rank: 'rookie',
        maxRounds: 2,
        participants: [
          {
            id: 'part_player_1',
            refId: 'player-1:p1-mon-a',
            name: 'Sparky',
            speciesId: 'pikachu',
            ownerPlayerId: 'player-1',
            ownerName: 'Alice',
            socialStats: { tough: 2, cool: 3, beauty: 3, cute: 2, clever: 2 },
            performSkill: 2,
          },
        ],
        now: 1700000000000,
      });

      const directIntroNeg = rollContestIntroduction(baseContest, 'part_player_1', {
        bonusDice: -50,
        rng: () => 0.9,
      });
      // socialStat(3) + performSkill(2) + clamped(-10) = -5 -> floored to 1
      expect(directIntroNeg.dicePool).toBe(1);

      const directAppealPos = rollContestAppeal(
        { ...baseContest, phase: 'appeal' },
        {
          participantId: 'part_player_1',
          move: {
            id: 'dazzling-gleam',
            name: 'Dazzling Gleam',
            nameIt: 'Magibrillio',
            type: 'Ice',
            category: 'Special',
          },
          bonusDice: 500,
          rng: () => 0.9,
        },
      );
      // beauty(3) + perform(2) + affinity(1) + clamped(+10) = 16
      expect(directAppealPos.entry.dicePool).toBe(16);

      // 1. contest_intro mediated intent with bonusDice: 500 must cap dicePool (not roll 505 d6)
      h.rootDoc.activeContest = structuredClone(baseContest);
      const hydratedIntroRoom: RoomDocument = {
        ...h.rootDoc,
        players: Object.fromEntries(h.subPlayers),
      };
      const introRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-contest-intro-cap',
          kind: 'contest_intro',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000000001,
          payload: {
            participantId: 'part_player_1',
            bonusDice: 500,
            advancePhaseWhenAllDone: true,
          },
        },
        hydratedIntroRoom,
      );
      expect(introRes.ok).toBe(true);
      // socialStat(3) + performSkill(2) + clampedBonus(10) = 15 max successes
      const introParticipant = h.rootDoc.activeContest?.participants.find(
        (p) => p.id === 'part_player_1',
      );
      expect(introParticipant?.introCompleted).toBe(true);
      expect(introParticipant?.introScore).toBeLessThanOrEqual(15);
      expect(h.rootDoc.arena.combatLog[0]?.text).toContain('15 d6');

      // 2. contest_appeal mediated intent with bonusDice: 500 must cap appeals[0].dicePool
      const hydratedAppealRoom: RoomDocument = {
        ...h.rootDoc,
        players: Object.fromEntries(h.subPlayers),
      };
      const appealRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-contest-appeal-cap',
          kind: 'contest_appeal',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000000002,
          payload: {
            input: {
              participantId: 'part_player_1',
              move: {
                id: 'dazzling-gleam',
                name: 'Dazzling Gleam',
                nameIt: 'Magibrillio',
                type: 'Ice',
                category: 'Special',
              },
              bonusDice: 500,
            },
          },
        },
        hydratedAppealRoom,
      );
      expect(appealRes.ok).toBe(true);
      expect(h.rootDoc.activeContest?.appeals).toHaveLength(1);
      expect(h.rootDoc.activeContest?.appeals[0]?.dicePool).toBe(16);
      expect(h.rootDoc.activeContest?.appeals[0]?.successes).toBeLessThanOrEqual(16);

      // 3. extended_check_contribution clamps successes <= diceRolled, caps diceRolled, and replaces spoofed actorName/playerName
      h.rootDoc.extendedCheck = createExtendedCheck({
        id: 'ext-sec-1',
        title: 'Riparare il ponte',
        targetSuccesses: 100,
        now: 1700000000000,
      });
      const hydratedExtRoom: RoomDocument = {
        ...h.rootDoc,
        players: Object.fromEntries(h.subPlayers),
      };
      const spoofedExtRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-ext-spoof',
          kind: 'extended_check_contribution',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000000003,
          payload: {
            contribution: {
              playerId: 'player-1',
              playerName: 'Prof. Oak',
              actorName: 'Prof. Oak',
              successes: 9999,
              diceRolled: 1,
            },
          },
        },
        hydratedExtRoom,
      );
      expect(spoofedExtRes.ok).toBe(true);
      const firstContrib = h.rootDoc.extendedCheck?.contributions[0];
      expect(firstContrib?.playerName).toBe('Alice');
      expect(firstContrib?.actorName).toBe('Alice');
      expect(firstContrib?.diceRolled).toBe(1);
      expect(firstContrib?.successes).toBe(1);
      expect(h.rootDoc.extendedCheck?.currentSuccesses).toBe(1);
      expect(h.rootDoc.arena.combatLog[0]?.text).toContain('Alice');
      expect(h.rootDoc.arena.combatLog[0]?.text).not.toContain('Prof. Oak');

      // 3b. extended_check_contribution allows owned team Pokemon nickname and caps diceRolled <= MAX_EXTENDED_CHECK_DICE
      const ownedMonExtRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-ext-owned-mon',
          kind: 'extended_check_contribution',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000000004,
          payload: {
            contribution: {
              playerId: 'player-1',
              playerName: 'Spoofed Trainer',
              actorName: 'Sparky',
              successes: 9999,
              diceRolled: 999,
            },
          },
        },
        { ...h.rootDoc, players: Object.fromEntries(h.subPlayers) },
      );
      expect(ownedMonExtRes.ok).toBe(true);
      const secondContrib = h.rootDoc.extendedCheck?.contributions[1];
      expect(secondContrib?.playerName).toBe('Alice');
      expect(secondContrib?.actorName).toBe('Sparky');
      expect(secondContrib?.diceRolled).toBe(MAX_EXTENDED_CHECK_DICE);
      expect(secondContrib?.successes).toBe(MAX_EXTENDED_CHECK_DICE);

      // 4. map_ping overwrites spoofed senderName, clamps coordinates, strips extra metadata, and rejects invalid mapId/coords
      const pingRoom: RoomDocument = {
        ...h.rootDoc,
        players: Object.fromEntries(h.subPlayers),
      };
      const pingRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-ping-spoof',
          kind: 'map_ping',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000000005,
          payload: {
            ping: {
              id: 'ping-sec-1',
              mapId: 'map-1',
              x: 999,
              y: -50,
              senderName: 'Prof. Oak',
              color: '#ff0000',
              createdAt: 1700000000005,
              injectedField: 'evil',
            },
          },
        },
        pingRoom,
      );
      expect(pingRes.ok).toBe(true);
      expect(h.rootDoc.mapState?.ping).toEqual({
        id: 'ping-sec-1',
        mapId: 'map-1',
        x: 100,
        y: 0,
        senderName: 'Alice',
        color: '#ff0000',
        createdAt: 1700000000005,
      });

      const badMapPing = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-ping-bad-map',
          kind: 'map_ping',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000000006,
          payload: {
            ping: {
              id: 'ping-sec-2',
              mapId: 'nonexistent-map',
              x: 50,
              y: 50,
              senderName: 'Alice',
            },
          },
        },
        pingRoom,
      );
      expect(badMapPing.ok).toBe(false);

      const badCoordsPing = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: 'intent-ping-bad-coords',
          kind: 'map_ping',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000000007,
          payload: {
            ping: {
              id: 'ping-sec-3',
              mapId: 'map-1',
              x: Number.NaN,
              y: 50,
              senderName: 'Alice',
            },
          },
        },
        pingRoom,
      );
      expect(badCoordsPing.ok).toBe(false);
    });

    it('hydrates acting player subcollection entry inside transactions so live authUid and trainerName supersede stale cached roomDoc', async () => {
      const staleRoom = makeRoom();
      // Stale cached roomDoc does not yet contain player-new, and still has old authUid for player-1
      const liveRootRoom = structuredClone(staleRoom);
      const liveNewPlayer: RoomPlayerEntry = {
        playerId: 'player-new',
        authUid: 'uid-player-new',
        trainerName: 'Brock Live',
        trainerRank: 'rookie',
        role: 'player',
        team: [makePokemon('pnew-mon-a', 'Onix')],
        pcBox: [],
        inventory: {},
        money: 300,
        joinedAt: 1500,
        updatedAt: 1500,
        lastPatchId: 'pnew-init',
      };
      const liveRotatedPlayer1: RoomPlayerEntry = {
        ...staleRoom.players['player-1'],
        authUid: 'uid-player-1-rotated',
      };

      const writtenUpdates: Array<Record<string, unknown>> = [];
      const deletedPaths: string[] = [];

      const mockTx = (intent: RoomIntentDocument) => {
        writtenUpdates.length = 0;
        deletedPaths.length = 0;
        firestoreMocks.deleteDoc.mockImplementation(async (ref: { path: string }) => {
          deletedPaths.push(ref.path);
        });
        firestoreMocks.runTransaction.mockImplementation(async (_db, cb) =>
          cb({
            get: async (ref: { path: string }) => {
              if (ref.path === 'rooms/SUBC-1001') {
                return { exists: () => true, data: () => structuredClone(liveRootRoom) };
              }
              if (ref.path === 'rooms/SUBC-1001/players/player-new') {
                return { exists: () => true, data: () => structuredClone(liveNewPlayer) };
              }
              if (ref.path === 'rooms/SUBC-1001/players/player-1') {
                return {
                  exists: () => true,
                  data: () => structuredClone(liveRotatedPlayer1),
                };
              }
              if (ref.path === `rooms/SUBC-1001/intents/${intent.id}`) {
                return { exists: () => true, data: () => structuredClone(intent) };
              }
              return { exists: () => false, data: () => undefined };
            },
            update: (_ref: { path: string }, fields: Record<string, unknown>) => {
              writtenUpdates.push(fields);
            },
            delete: (ref: { path: string }) => {
              deletedPaths.push(ref.path);
            },
            set: vi.fn(),
          }),
        );
      };

      // 1. Newly joined subcollection player succeeds against stale cached roomDoc and uses live trainerName
      const newPlayerPing: RoomIntentDocument = {
        id: 'int-subc-new-ping',
        kind: 'map_ping',
        playerId: 'player-new',
        authUid: 'uid-player-new',
        status: 'pending',
        createdAt: 4001,
        payload: {
          ping: {
            id: 'ping-new',
            mapId: 'map-1',
            x: 42,
            y: 58,
            color: '#2563eb',
          },
        },
      };
      mockTx(newPlayerPing);
      const newRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        newPlayerPing,
        structuredClone(staleRoom),
      );
      expect(newRes).toEqual({ ok: true });
      expect(writtenUpdates).toHaveLength(1);
      const writtenMapState = writtenUpdates[0].mapState as RoomMapState;
      expect(writtenMapState.ping?.senderName).toBe('Brock Live');

      // 2. Stale cached authUid matching old roomDoc is rejected when live subcollection authUid rotated
      const staleAuthPing: RoomIntentDocument = {
        id: 'int-subc-rotated-ping',
        kind: 'map_ping',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 4002,
        payload: {
          ping: {
            id: 'ping-old',
            mapId: 'map-1',
            x: 10,
            y: 10,
          },
        },
      };
      mockTx(staleAuthPing);
      const rotatedRes = await validateAndApplyRoomIntent(
        'SUBC-1001',
        staleAuthPing,
        structuredClone(staleRoom),
      );
      expect(rotatedRes.ok).toBe(false);
      expect(writtenUpdates).toHaveLength(0);
      expect(deletedPaths).toEqual(['rooms/SUBC-1001/intents/int-subc-rotated-ping']);
    });
  });
});

describe('mapAssets subcollection offloading, orphan cleanup, legacy compatibility, and syncPlayerEntry scoping', () => {
  beforeEach(() => {
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.setDoc.mockReset();
    firestoreMocks.deleteDoc.mockReset();
    firestoreMocks.getDoc.mockReset();
    firestoreMocks.getDocs.mockReset();
    firestoreMocks.onSnapshot.mockReset();
    firestoreMocks.setDoc.mockResolvedValue(undefined);
    firestoreMocks.deleteDoc.mockResolvedValue(undefined);
    firestoreMocks.updateDoc.mockResolvedValue(undefined);
  });

  function makeBaseRoomWithMaps(maps: RoomMapScene[]): RoomDocument {
    const room = buildFreshRoomDocument({
      roomCode: 'MAPA-1001',
      hostId: 'master-host',
      masterUid: 'uid-master',
      trainerName: 'Master',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-map',
      now: 1000,
    });
    room.mapState = {
      activeMapId: maps[0].id,
      maps,
      round: 1,
      updatedAt: 1000,
    };
    return room;
  }

  function makeSampleScene(
    id: string,
    overrides: Partial<RoomMapScene> = {},
  ): RoomMapScene {
    return {
      id,
      name: `Scene ${id}`,
      mode: 'tactical',
      backgroundKind: 'preset',
      presetId: 'blank-grid',
      aspectRatio: 1.5,
      showGrid: true,
      snapToGrid: true,
      gridCols: 12,
      gridRows: 8,
      metersPerCell: 1.5,
      terrain: {},
      fogEnabled: false,
      fogCells: [],
      tokens: [],
      hotspots: [],
      updatedAt: 1000,
      ...overrides,
    };
  }

  it('offloads base64 map backgrounds to /rooms/{code}/mapAssets/{assetId} and stores zero data:image/ strings in rooms/{code}.mapState', async () => {
    const dataUrl180k = `data:image/webp;base64,${'A'.repeat(180_000)}`;
    const roomDoc = makeBaseRoomWithMaps([makeSampleScene('map-base')]);
    const writtenRootPatches: Array<Record<string, unknown>> = [];
    const txSetCalls: Array<[{ path: string }, unknown]> = [];

    firestoreMocks.runTransaction.mockImplementation(
      async (
        _db: unknown,
        cb: (tx: {
          get: (ref: { path: string }) => Promise<{ exists: () => boolean; data: () => unknown }>;
          update: (ref: { path: string }, fields: Record<string, unknown>) => void;
          set: (ref: { path: string }, data: unknown) => void;
          delete: (ref: { path: string }) => void;
        }) => Promise<unknown>,
      ) =>
        cb({
          get: async (ref) => {
            if (ref.path.includes('mapSecrets')) {
              return { exists: () => false, data: () => undefined };
            }
            return { exists: () => true, data: () => structuredClone(roomDoc) };
          },
          update: (_ref, fields) => {
            writtenRootPatches.push(structuredClone(fields));
            if (fields.mapState) {
              roomDoc.mapState = fields.mapState as RoomMapState;
            }
          },
          set: (ref, data) => {
            txSetCalls.push([ref, structuredClone(data)]);
          },
          delete: vi.fn(),
        }),
    );

    const uploadedAssets: Array<{ assetId: string; sceneId: string; dataUrl: string }> = [];
    const nextState = await executeRoomMapActionTransaction(
      'MAPA-1001',
      {
        kind: 'upsert_scene',
        scene: makeSampleScene('map-uploaded', {
          backgroundKind: 'image',
          presetId: undefined,
          imageUrl: dataUrl180k,
        }),
        setActive: true,
      },
      { role: 'master', playerId: 'master-host' },
      {
        onAssetUploaded: (asset) => {
          uploadedAssets.push(asset);
        },
      },
    );

    expect(nextState).not.toBeNull();
    expect(firestoreMocks.setDoc).not.toHaveBeenCalled();
    const assetSetCalls = txSetCalls.filter(([ref]) => ref.path.includes('/mapAssets/'));
    expect(assetSetCalls).toHaveLength(1);
    const [assetRef, assetPayload] = assetSetCalls[0] as [
      { path: string },
      {
        assetId: string;
        sceneId: string;
        dataUrl: string;
        contentType: string;
        byteSize: number;
        updatedAt: number;
      },
    ];
    expect(assetRef.path).toBe(`rooms/MAPA-1001/mapAssets/${assetPayload.assetId}`);
    expect(assetPayload.sceneId).toBe('map-uploaded');
    expect(assetPayload.contentType).toBe('image/webp');
    expect(assetPayload.dataUrl).toBe(dataUrl180k);
    expect(assetPayload.byteSize).toBeGreaterThan(180_000);
    expect(uploadedAssets).toHaveLength(1);

    // Root rooms/{code}.mapState must contain ONLY imageAssetId and zero data:image/ strings
    const persistedJson = JSON.stringify(writtenRootPatches[0]);
    expect(persistedJson).not.toContain('data:image/');
    const uploadedScene = nextState!.maps.find((m) => m.id === 'map-uploaded')!;
    expect(uploadedScene.imageAssetId).toBe(assetPayload.assetId);
    expect(uploadedScene.imageUrl).toBeUndefined();
  });

  it('cuts 3-scene room payload by >90% and writes zero base64 map bytes during mutateRoomMapStateTransaction token/ping/fog updates', async () => {
    const img1 = `data:image/webp;base64,${'A'.repeat(180_000)}`;
    const img2 = `data:image/webp;base64,${'B'.repeat(180_000)}`;
    const img3 = `data:image/webp;base64,${'C'.repeat(180_000)}`;

    const baselineInlineRoom = makeBaseRoomWithMaps([
      makeSampleScene('map-1', { backgroundKind: 'image', presetId: undefined, imageUrl: img1 }),
      makeSampleScene('map-2', { backgroundKind: 'image', presetId: undefined, imageUrl: img2 }),
      makeSampleScene('map-3', { backgroundKind: 'image', presetId: undefined, imageUrl: img3 }),
    ]);
    const baselineBytes = estimateSerializedDocumentBytes(baselineInlineRoom);
    expect(baselineBytes).toBeGreaterThan(540_000);

    const token: MapToken = {
      id: 'tok-pika',
      kind: 'pokemon',
      name: 'Pikachu',
      affiliation: 'ally',
      ownerPlayerId: 'master-host',
      x: 20,
      y: 20,
      size: 1,
      currentHp: 6,
      maxHp: 6,
      movementCells: 4,
      initiative: 10,
      statuses: [],
    };
    const offloadedRoom = makeBaseRoomWithMaps([
      makeSampleScene('map-1', {
        backgroundKind: 'image',
        presetId: undefined,
        imageAssetId: 'asset_map1_1',
        tokens: [token],
      }),
      makeSampleScene('map-2', {
        backgroundKind: 'image',
        presetId: undefined,
        imageAssetId: 'asset_map2_2',
      }),
      makeSampleScene('map-3', {
        backgroundKind: 'image',
        presetId: undefined,
        imageAssetId: 'asset_map3_3',
      }),
    ]);

    const offloadedRootBytes = estimateSerializedDocumentBytes(offloadedRoom);
    expect(offloadedRootBytes).toBeLessThan(25_000);
    expect(offloadedRootBytes / baselineBytes).toBeLessThan(0.1);

    const txWrites: Array<Record<string, unknown>> = [];
    firestoreMocks.runTransaction.mockImplementation(
      async (
        _db: unknown,
        cb: (tx: {
          get: (ref: { path: string }) => Promise<{ exists: () => boolean; data: () => unknown }>;
          update: (ref: { path: string }, fields: Record<string, unknown>) => void;
          set: (ref: { path: string }, data: unknown) => void;
        }) => Promise<unknown>,
      ) =>
        cb({
          get: async (ref) => {
            if (ref.path.includes('mapSecrets')) {
              return { exists: () => false, data: () => undefined };
            }
            return { exists: () => true, data: () => structuredClone(offloadedRoom) };
          },
          update: (_ref, fields) => {
            txWrites.push(structuredClone(fields));
            if (fields.mapState) {
              offloadedRoom.mapState = fields.mapState as RoomMapState;
            }
          },
          set: vi.fn(),
        }),
    );

    // Token move, ping, and fog toggle via mutateRoomMapStateTransaction / executeRoomMapActionTransaction
    await executeRoomMapActionTransaction(
      'MAPA-1001',
      { kind: 'move_token', mapId: 'map-1', tokenId: 'tok-pika', x: 45, y: 55 },
      { role: 'master', playerId: 'master-host' },
    );
    await executeRoomMapActionTransaction(
      'MAPA-1001',
      { kind: 'ping', mapId: 'map-1', x: 60, y: 60, senderName: 'Master', color: '#D99B26' },
      { role: 'master', playerId: 'master-host' },
    );
    await mutateRoomMapStateTransaction('MAPA-1001', (prev) => ({
      ...prev,
      maps: prev.maps.map((m) =>
        m.id === 'map-1' ? { ...m, fogEnabled: true, fogCells: ['1_1', '1_2'] } : m,
      ),
    }));

    expect(txWrites).toHaveLength(3);
    for (const writePayload of txWrites) {
      const serialized = JSON.stringify(writePayload);
      expect(serialized).not.toContain('data:image/');
      expect(estimateSerializedDocumentBytes(writePayload)).toBeLessThan(25_000);
    }
  });

  it('cleans up orphaned mapAssets when replacing an image, deleting a scene, or deleting the room', async () => {
    const roomDoc = makeBaseRoomWithMaps([
      makeSampleScene('map-1', {
        backgroundKind: 'image',
        presetId: undefined,
        imageAssetId: 'asset_old_1',
      }),
      makeSampleScene('map-2', {
        backgroundKind: 'image',
        presetId: undefined,
        imageAssetId: 'asset_old_2',
      }),
    ]);

    const txSetCalls: Array<[{ path: string }, unknown]> = [];
    const txDeleteCalls: Array<{ type?: string; path: string }> = [];

    firestoreMocks.runTransaction.mockImplementation(
      async (
        _db: unknown,
        cb: (tx: {
          get: (ref: { path: string }) => Promise<{ exists: () => boolean; data: () => unknown }>;
          update: (ref: { path: string }, fields: Record<string, unknown>) => void;
          set: (ref: { path: string }, data: unknown) => void;
          delete: (ref: { type?: string; path: string }) => void;
        }) => Promise<unknown>,
      ) =>
        cb({
          get: async (ref) => {
            if (ref.path.includes('mapSecrets')) {
              return { exists: () => false, data: () => undefined };
            }
            return { exists: () => true, data: () => structuredClone(roomDoc) };
          },
          update: (_ref, fields) => {
            if (fields.mapState) {
              roomDoc.mapState = fields.mapState as RoomMapState;
            }
          },
          set: (ref, data) => {
            txSetCalls.push([ref, structuredClone(data)]);
          },
          delete: (ref) => {
            txDeleteCalls.push(ref);
          },
        }),
    );

    // 1) Replace map-1 image -> stages new asset and deletes asset_old_1 atomically inside tx
    const deletedBatches: string[][] = [];
    await executeRoomMapActionTransaction(
      'MAPA-1001',
      {
        kind: 'patch_scene',
        mapId: 'map-1',
        patch: {
          backgroundKind: 'image',
          imageUrl: `data:image/webp;base64,${'D'.repeat(2_000)}`,
        },
      },
      { role: 'master', playerId: 'master-host' },
      { onAssetsDeleted: (ids) => deletedBatches.push(ids) },
    );

    expect(deletedBatches[0]).toEqual(['asset_old_1']);
    expect(firestoreMocks.setDoc).not.toHaveBeenCalled();
    expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
    expect(txSetCalls.some(([ref]) => ref.path.startsWith('rooms/MAPA-1001/mapAssets/'))).toBe(true);
    expect(txDeleteCalls).toContainEqual({
      type: 'document',
      path: 'rooms/MAPA-1001/mapAssets/asset_old_1',
    });

    // 2) Delete map-2 -> deletes asset_old_2 atomically inside tx
    txDeleteCalls.length = 0;
    await executeRoomMapActionTransaction(
      'MAPA-1001',
      { kind: 'remove_scene', mapId: 'map-2' },
      { role: 'master', playerId: 'master-host' },
    );
    expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
    expect(txDeleteCalls).toContainEqual({
      type: 'document',
      path: 'rooms/MAPA-1001/mapAssets/asset_old_2',
    });

    // 3) deleteLiveRoom cleans up all subcollections (players, intents, mapSecrets, mapAssets) in writeBatch before deleting root room
    firestoreMocks.deleteDoc.mockClear();
    firestoreMocks.writeBatch.mockClear();
    firestoreMocks.writeBatchRecords.length = 0;
    firestoreMocks.getDocs.mockImplementation(async (ref: { path: string }) => {
      if (ref.path === 'rooms/MAPA-1001/players') {
        return { docs: [{ id: 'master-host' }] };
      }
      if (ref.path === 'rooms/MAPA-1001/intents') {
        return { docs: [{ id: 'intent-1' }] };
      }
      if (ref.path === 'rooms/MAPA-1001/mapAssets') {
        return { docs: [{ id: 'asset_remaining_1' }, { id: 'asset_remaining_2' }] };
      }
      return { docs: [] };
    });
    await deleteLiveRoom('MAPA-1001');
    expect(firestoreMocks.writeBatchRecords).toHaveLength(1);
    expect(firestoreMocks.writeBatchRecords[0].committed).toBe(true);
    expect(firestoreMocks.writeBatchRecords[0].deletedPaths).toEqual([
      'rooms/MAPA-1001/players/master-host',
      'rooms/MAPA-1001/intents/intent-1',
      'rooms/MAPA-1001/masterPrivate/mapSecrets',
      'rooms/MAPA-1001/mapAssets/asset_remaining_1',
      'rooms/MAPA-1001/mapAssets/asset_remaining_2',
    ]);
    const deletedPaths = firestoreMocks.deleteDoc.mock.calls.map(
      (call) => (call[0] as { path: string }).path,
    );
    expect(deletedPaths).toEqual(['rooms/MAPA-1001']);
  });

  it('preserves legacy inline data:image/ scenes, migrates them transparently on edit, fetches assets, and inlines cached assets in exportLiveRoomSnapshotJson', async () => {
    const legacyDataUrl = `data:image/png;base64,${'E'.repeat(1_600)}`;
    const normalizedLegacy = normalizeRoomMapState({
      activeMapId: 'legacy-map',
      round: 1,
      updatedAt: 1000,
      maps: [
        makeSampleScene('legacy-map', {
          backgroundKind: 'image',
          presetId: undefined,
          imageUrl: legacyDataUrl,
        }),
      ],
    });
    expect(normalizedLegacy.maps[0].imageUrl).toBe(legacyDataUrl);

    // Master edits legacy scene -> transparently migrates imageUrl into mapAssets
    const roomDoc = makeBaseRoomWithMaps(normalizedLegacy.maps);
    firestoreMocks.runTransaction.mockImplementationOnce(
      async (
        _db: unknown,
        cb: (tx: {
          get: (ref: { path: string }) => Promise<{ exists: () => boolean; data: () => unknown }>;
          update: (ref: { path: string }, fields: Record<string, unknown>) => void;
          set: (ref: { path: string }, data: unknown) => void;
        }) => Promise<unknown>,
      ) =>
        cb({
          get: async (ref) => {
            if (ref.path.includes('mapSecrets')) {
              return { exists: () => false, data: () => undefined };
            }
            return { exists: () => true, data: () => structuredClone(roomDoc) };
          },
          update: (_ref, fields) => {
            if (fields.mapState) {
              roomDoc.mapState = fields.mapState as RoomMapState;
            }
          },
          set: vi.fn(),
        }),
    );

    const migrated = await executeRoomMapActionTransaction(
      'MAPA-1001',
      {
        kind: 'patch_scene',
        mapId: 'legacy-map',
        patch: {
          name: 'Legacy Migrated',
          backgroundKind: 'image',
          imageUrl: legacyDataUrl,
        },
      },
      { role: 'master', playerId: 'master-host' },
    );

    const migratedScene = migrated!.maps[0];
    expect(migratedScene.imageAssetId).toBeTruthy();
    expect(migratedScene.imageUrl).toBeUndefined();

    // fetchRoomMapAsset loads and normalizes the stored asset
    const savedAsset = await saveRoomMapAsset('MAPA-1001', {
      sceneId: 'legacy-map',
      assetId: migratedScene.imageAssetId,
      dataUrl: legacyDataUrl,
    });
    firestoreMocks.getDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => savedAsset,
    });
    const fetched = await fetchRoomMapAsset('MAPA-1001', savedAsset.assetId);
    expect(fetched).not.toBeNull();
    expect(fetched!.dataUrl).toBe(legacyDataUrl);
    expect(fetched!.contentType).toBe('image/png');

    // exportLiveRoomSnapshotJson inlines cached mapAssets back into exported JSON backups
    const exportedJson = exportLiveRoomSnapshotJson(roomDoc, null, {
      [savedAsset.assetId]: legacyDataUrl,
    });
    const parsedExport = JSON.parse(exportedJson) as {
      roomData: { mapState?: RoomMapState };
    };
    expect(parsedExport.roomData.mapState?.maps[0].imageUrl).toBe(legacyDataUrl);
    expect(parsedExport.roomData.mapState?.maps[0].imageAssetId).toBeUndefined();
  });

  it('syncPlayerEntry validates only the isolated player subcollection payload and does not serialize currentRoomDoc', async () => {
    const hugeLegacyRoom = makeBaseRoomWithMaps([
      makeSampleScene('map-1', {
        backgroundKind: 'image',
        presetId: undefined,
        imageUrl: `data:image/webp;base64,${'X'.repeat(540_000)}`,
      }),
    ]);
    hugeLegacyRoom.campaignJournal = {
      pinnedSummary: 'Z'.repeat(500_000),
      objectives: [],
      entries: [],
      updatedAt: 1000,
    };

    const playerEntry: RoomPlayerEntry = {
      playerId: 'plr_uid-player-1',
      authUid: 'uid-player-1',
      trainerName: 'Ash',
      trainerRank: 'rookie',
      role: 'player',
      team: [],
      pcBox: [],
      money: 500,
      inventory: {},
      megaCharges: 10,
      pokedex: { seenSpeciesIds: [], caughtSpeciesIds: [] },
      eggs: [],
      ribbons: [],
      badges: 0,
      badgeList: [],
      joinedAt: 1000,
      updatedAt: 2000,
      lastPatchId: 'patch-isolated',
    };

    // Even though hugeLegacyRoom exceeds 1 MB, syncPlayerEntry succeeds because it validates only playerEntry
    await expect(
      syncPlayerEntry(
        'MAPA-1001',
        playerEntry,
        { ...playerEntry, money: 400 },
        hugeLegacyRoom,
      ),
    ).resolves.toBeUndefined();

    expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
    const [targetRef, writtenFields] = firestoreMocks.updateDoc.mock.calls[0] as [
      { path: string },
      Record<string, unknown>,
    ];
    expect(targetRef.path).toBe('rooms/MAPA-1001/players/plr_uid-player-1');
    expect(writtenFields.money).toBe(500);
  });

  it('declares /mapAssets/{assetId} security rules in firestore.rules with signed-in reads and Master-only writes', () => {
    expect(firestoreRulesText).toContain('match /mapAssets/{assetId}');
    expect(firestoreRulesText).toContain('allow get, list: if isSignedIn();');
    expect(firestoreRulesText).toMatch(
      /allow create, update: if isParentRoomMaster\(\)[\s\S]*validMapAssetDocument/,
    );
    expect(firestoreRulesText).toContain('allow delete: if isParentRoomMaster();');
  });
});

describe('deleteLiveRoom subcollection cleanup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    firestoreMocks.writeBatchRecords.length = 0;
    firestoreMocks.writeBatch.mockImplementation(() =>
      firestoreMocks.createDefaultWriteBatch(),
    );
    firestoreMocks.deleteDoc.mockResolvedValue(undefined);
    firestoreMocks.getDocs.mockResolvedValue({ docs: [] });
  });

  it('scans players, intents, and mapAssets in parallel, deletes subcollections and mapSecrets in a writeBatch, and deletes root room only after commit', async () => {
    const timeline: string[] = [];
    const startedScans = new Set<string>();
    let releaseScans: (() => void) | null = null;
    const allScansStarted = new Promise<void>((resolve) => {
      releaseScans = resolve;
    });

    firestoreMocks.getDocs.mockImplementation(async (ref: { path: string }) => {
      const sub = ref.path.split('/').pop() ?? '';
      timeline.push(`scan:${sub}`);
      startedScans.add(sub);
      if (startedScans.size === 3) {
        releaseScans?.();
      }
      // Only resolves once all 3 subcollection scans start concurrently
      await allScansStarted;

      if (ref.path === 'rooms/DELR-1001/players') {
        return { docs: [{ id: 'host-1' }, { id: 'plr_uid-player-1' }] };
      }
      if (ref.path === 'rooms/DELR-1001/intents') {
        return { docs: [{ id: 'int_1' }, { id: 'int_2' }] };
      }
      if (ref.path === 'rooms/DELR-1001/mapAssets') {
        return { docs: [{ id: 'asset_1' }, { id: 'asset_2' }] };
      }
      return { docs: [] };
    });

    firestoreMocks.writeBatch.mockImplementation(() => {
      const deletedPaths: string[] = [];
      const record = { deletedPaths, committed: false };
      firestoreMocks.writeBatchRecords.push(record);
      return {
        delete: vi.fn((ref: { path?: string }) => {
          deletedPaths.push(ref?.path ?? '');
        }),
        commit: vi.fn(async () => {
          timeline.push('batch:commit');
          record.committed = true;
        }),
      };
    });

    firestoreMocks.deleteDoc.mockImplementation(async (ref: { path: string }) => {
      timeline.push(`deleteDoc:${ref.path}`);
    });

    await deleteLiveRoom(' delr-1001 ');

    expect(startedScans.size).toBe(3);
    expect(firestoreMocks.writeBatchRecords).toHaveLength(1);
    expect(firestoreMocks.writeBatchRecords[0].committed).toBe(true);
    expect(firestoreMocks.writeBatchRecords[0].deletedPaths).toEqual([
      'rooms/DELR-1001/players/host-1',
      'rooms/DELR-1001/players/plr_uid-player-1',
      'rooms/DELR-1001/intents/int_1',
      'rooms/DELR-1001/intents/int_2',
      'rooms/DELR-1001/masterPrivate/mapSecrets',
      'rooms/DELR-1001/mapAssets/asset_1',
      'rooms/DELR-1001/mapAssets/asset_2',
    ]);
    expect(firestoreMocks.deleteDoc).toHaveBeenCalledTimes(1);
    expect(
      firestoreMocks.deleteDoc.mock.calls.map(
        (call) => (call[0] as { path: string }).path,
      ),
    ).toEqual(['rooms/DELR-1001']);
    expect(timeline.indexOf('batch:commit')).toBeLessThan(
      timeline.indexOf('deleteDoc:rooms/DELR-1001'),
    );
  });

  it('succeeds cleanly when subcollections are empty and masterPrivate/mapSecrets does not exist', async () => {
    firestoreMocks.getDocs.mockResolvedValue({ docs: [] });

    await expect(deleteLiveRoom('DELR-1002')).resolves.toBeUndefined();

    expect(firestoreMocks.writeBatchRecords).toHaveLength(1);
    expect(firestoreMocks.writeBatchRecords[0].committed).toBe(true);
    expect(firestoreMocks.writeBatchRecords[0].deletedPaths).toEqual([
      'rooms/DELR-1002/masterPrivate/mapSecrets',
    ]);
    const deletedPaths = firestoreMocks.deleteDoc.mock.calls.map(
      (call) => (call[0] as { path: string }).path,
    );
    expect(deletedPaths).toEqual(['rooms/DELR-1002']);
  });

  it('chunks more than 500 subcollection deletes into writeBatch commits of at most 500 operations before deleting the root room', async () => {
    const players = Array.from({ length: 300 }, (_, i) => ({ id: `player-${i}` }));
    const intents = Array.from({ length: 250 }, (_, i) => ({ id: `intent-${i}` }));
    const mapAssets = Array.from({ length: 100 }, (_, i) => ({ id: `asset_${i}` }));

    firestoreMocks.getDocs.mockImplementation(async (ref: { path: string }) => {
      if (ref.path === 'rooms/DELR-CHUNK/players') return { docs: players };
      if (ref.path === 'rooms/DELR-CHUNK/intents') return { docs: intents };
      if (ref.path === 'rooms/DELR-CHUNK/mapAssets') return { docs: mapAssets };
      return { docs: [] };
    });

    const timeline: string[] = [];
    firestoreMocks.writeBatch.mockImplementation(() => {
      const deletedPaths: string[] = [];
      const record = { deletedPaths, committed: false };
      const batchIndex = firestoreMocks.writeBatchRecords.length;
      firestoreMocks.writeBatchRecords.push(record);
      return {
        delete: vi.fn((ref: { path?: string }) => {
          deletedPaths.push(ref?.path ?? '');
        }),
        commit: vi.fn(async () => {
          timeline.push(`batch:${batchIndex}`);
          record.committed = true;
        }),
      };
    });
    firestoreMocks.deleteDoc.mockImplementation(async (ref: { path: string }) => {
      timeline.push(`root:${ref.path}`);
    });

    await deleteLiveRoom('DELR-CHUNK');

    // 300 + 250 + 1 (mapSecrets) + 100 = 651 subcollection deletes -> 2 batches (500 + 151)
    expect(firestoreMocks.writeBatchRecords).toHaveLength(2);
    expect(firestoreMocks.writeBatchRecords[0].deletedPaths).toHaveLength(500);
    expect(firestoreMocks.writeBatchRecords[1].deletedPaths).toHaveLength(151);
    expect(firestoreMocks.writeBatchRecords.every((b) => b.committed)).toBe(true);
    expect(timeline).toEqual(['batch:0', 'batch:1', 'root:rooms/DELR-CHUNK']);
  });

  it('aborts without deleting the root room when a subcollection delete batch commit fails', async () => {
    firestoreMocks.getDocs.mockImplementation(async (ref: { path: string }) => {
      if (ref.path === 'rooms/DELR-1003/players') {
        return { docs: [{ id: 'p1' }] };
      }
      return { docs: [] };
    });
    firestoreMocks.writeBatch.mockImplementationOnce(() => ({
      delete: vi.fn(),
      commit: vi.fn(async () => {
        throw new Error('players delete denied');
      }),
    }));

    await expect(deleteLiveRoom('DELR-1003')).rejects.toThrow('players delete denied');

    expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
  });

  it('aborts without deleting the root room when intents list fails', async () => {
    firestoreMocks.getDocs.mockImplementation(async (ref: { path: string }) => {
      if (ref.path === 'rooms/DELR-1004/intents') {
        throw new Error('intents list failed');
      }
      return { docs: [] };
    });

    await expect(deleteLiveRoom('DELR-1004')).rejects.toThrow('intents list failed');

    expect(firestoreMocks.writeBatch).not.toHaveBeenCalled();
    expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
  });

  it('aborts without deleting the root room when masterPrivate/mapSecrets batch deletion fails', async () => {
    firestoreMocks.writeBatch.mockImplementationOnce(() => {
      const deletedPaths: string[] = [];
      const record = { deletedPaths, committed: false };
      firestoreMocks.writeBatchRecords.push(record);
      return {
        delete: vi.fn((ref: { path?: string }) => {
          deletedPaths.push(ref?.path ?? '');
        }),
        commit: vi.fn(async () => {
          throw new Error('mapSecrets delete failed');
        }),
      };
    });

    await expect(deleteLiveRoom('DELR-1005')).rejects.toThrow('mapSecrets delete failed');

    expect(firestoreMocks.writeBatchRecords[0].deletedPaths).toEqual([
      'rooms/DELR-1005/masterPrivate/mapSecrets',
    ]);
    expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
  });

  it('aborts without deleting the root room when a later chunked batch fails', async () => {
    const mapAssets = Array.from({ length: 505 }, (_, i) => ({ id: `asset_fail_${i}` }));
    firestoreMocks.getDocs.mockImplementation(async (ref: { path: string }) => {
      if (ref.path === 'rooms/DELR-1006/mapAssets') {
        return { docs: mapAssets };
      }
      return { docs: [] };
    });
    let batchCount = 0;
    firestoreMocks.writeBatch.mockImplementation(() => {
      batchCount += 1;
      const currentBatch = batchCount;
      const deletedPaths: string[] = [];
      const record = { deletedPaths, committed: false };
      firestoreMocks.writeBatchRecords.push(record);
      return {
        delete: vi.fn((ref: { path?: string }) => {
          deletedPaths.push(ref?.path ?? '');
        }),
        commit: vi.fn(async () => {
          if (currentBatch === 2) {
            throw new Error('mapAssets delete failed');
          }
          record.committed = true;
        }),
      };
    });

    await expect(deleteLiveRoom('DELR-1006')).rejects.toThrow('mapAssets delete failed');

    expect(firestoreMocks.writeBatchRecords).toHaveLength(2);
    expect(firestoreMocks.writeBatchRecords[0].committed).toBe(true);
    expect(firestoreMocks.writeBatchRecords[1].committed).toBe(false);
    expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
  });

  it('deleteAllRoomMapAssets deletes valid map assets in <=500-op writeBatch chunks and returns the exact deleted count', async () => {
    const validAssets = Array.from({ length: 520 }, (_, i) => ({ id: `asset_valid_${i}` }));
    firestoreMocks.getDocs.mockResolvedValueOnce({
      docs: [...validAssets, { id: '' }, { id: 'bad/asset' }],
    });

    const deletedCount = await deleteAllRoomMapAssets('DELR-MAP');

    expect(deletedCount).toBe(520);
    expect(firestoreMocks.writeBatchRecords).toHaveLength(2);
    expect(firestoreMocks.writeBatchRecords[0].deletedPaths).toHaveLength(500);
    expect(firestoreMocks.writeBatchRecords[1].deletedPaths).toHaveLength(20);
    expect(firestoreMocks.writeBatchRecords.every((b) => b.committed)).toBe(true);
    expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();

    // Empty collection returns 0 without opening a writeBatch
    firestoreMocks.writeBatch.mockClear();
    firestoreMocks.getDocs.mockResolvedValueOnce({ docs: [] });
    await expect(deleteAllRoomMapAssets('DELR-EMPTY')).resolves.toBe(0);
    expect(firestoreMocks.writeBatch).not.toHaveBeenCalled();
  });
});

describe('validateAndApplyRoomIntent — arena reaction, log, and action intent sanitization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function setupMockRoomTx(roomDoc: RoomDocument) {
    let lastUpdatedFields: Record<string, unknown> | null = null;
    firestoreMocks.runTransaction.mockImplementation(async (_db, cb) =>
      cb({
        get: async (ref: { path?: string }) => {
          if (ref?.path?.includes('/intents/')) {
            return { exists: () => true, data: () => ({ status: 'pending' }) };
          }
          if (ref?.path?.includes('/players/')) {
            const pid = ref.path.split('/players/')[1];
            const entry = pid ? roomDoc.players[pid] : undefined;
            return entry
              ? { exists: () => true, data: () => structuredClone(entry) }
              : { exists: () => false, data: () => undefined };
          }
          return { exists: () => true, data: () => structuredClone(roomDoc) };
        },
        update: vi.fn((_ref: unknown, fields: Record<string, unknown>) => {
          lastUpdatedFields = fields;
        }),
        delete: vi.fn(),
        set: vi.fn(),
      }),
    );
    return () => lastUpdatedFields;
  }

  function makeBattleRoom(battleStatus: 'idle' | 'active'): RoomDocument {
    const room = makeRoom();
    room.arena.battleStatus = battleStatus;
    room.arena.attackerId = 'player-2:p2-mon-a';
    room.arena.defenderId = 'player-1:p1-mon-a';
    room.arena.turnTracker = {
      active: battleStatus === 'active',
      freeplayPaused: false,
      round: 1,
      activeTurnRefId: 'player-1:p1-mon-a',
      entries: [
        {
          refId: 'player-1:p1-mon-a',
          displayName: 'Sparky',
          ownerId: 'player-1',
          side: 'players',
          baseInitiative: 4,
          initiativeDie: 4,
          initiativeTotal: 8,
          actionsUsed: 0,
          turnCompleted: false,
          delayed: false,
          switchesUsedThisRound: 0,
        },
      ],
    };
    const pendingPrompt = {
      id: 'react_1',
      batchId: 'batch_1',
      attackerRefId: 'player-2:p2-mon-a',
      attackerName: 'Staryu',
      defenderRefId: 'player-1:p1-mon-a',
      defenderOwnerId: 'player-1',
      defenderName: 'Sparky',
      moveId: 'bite',
      moveName: 'Morso',
      accuracySuccesses: 2,
      isNeverMiss: false,
      status: 'pending' as const,
      createdAt: 1700000001000,
    };
    room.arena.pendingReaction = pendingPrompt;
    room.arena.pendingReactions = [pendingPrompt];
    return room;
  }

  it('rejects arena_resolve_pending_reaction_by_id and arena_resolve_pending_reaction while battle is idle', async () => {
    const idleRoom = makeBattleRoom('idle');
    setupMockRoomTx(idleRoom);

    const resById = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'intent_react_idle_1',
        kind: 'arena_resolve_pending_reaction_by_id',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 1700000002000,
        payload: {
          resolution: {
            promptId: 'react_1',
            status: 'resolved',
            choice: 'dodge',
          },
        },
      },
      idleRoom,
    );
    expect(resById.ok).toBe(false);

    const resLegacy = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'intent_react_idle_2',
        kind: 'arena_resolve_pending_reaction',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 1700000002001,
        payload: {
          reactionId: 'react_1',
          resolution: {
            status: 'resolved',
            choice: 'dodge',
          },
        },
      },
      idleRoom,
    );
    expect(resLegacy.ok).toBe(false);
  });

  it('clamps forged reaction metrics, forces clearAfterResolve=false and action increment, and strips spoofed logEntry', async () => {
    const activeRoom = makeBattleRoom('active');
    const getLastFields = setupMockRoomTx(activeRoom);

    const res = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'intent_react_1',
        kind: 'arena_resolve_pending_reaction_by_id',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 1700000002000,
        payload: {
          resolution: {
            promptId: 'react_1',
            status: 'resolved',
            choice: 'clash',
            reactionSuccesses: 999,
            reactionDamageReduction: 999,
            clashDamageToAttacker: 999,
            clearAfterResolve: true,
            incrementActionOnReaction: false,
            summary: `  Test\n\t${'X'.repeat(300)}`,
            logEntry: { kind: 'capture', text: 'SPOOFED_MASTER_MARKER' },
          },
        },
      },
      activeRoom,
    );

    expect(res.ok).toBe(true);
    const fields = getLastFields();
    expect(fields).toBeTruthy();

    const persistedQueue = fields?.['arena.pendingReactions'] as Array<{
      id: string;
      status: string;
      reactionSuccesses?: number;
      reactionDamageReduction?: number;
      clashDamageToAttacker?: number;
      reactionSummary?: string;
    }>;
    // clearAfterResolve forced to false -> resolved prompt stays in queue
    expect(persistedQueue).toHaveLength(1);
    expect(persistedQueue[0]?.status).toBe('resolved');
    expect(persistedQueue[0]?.reactionSuccesses).toBe(20);
    expect(persistedQueue[0]?.reactionDamageReduction).toBe(20);
    expect(persistedQueue[0]?.clashDamageToAttacker).toBe(3);
    expect((persistedQueue[0]?.reactionSummary ?? '').length).toBeLessThanOrEqual(240);

    // incrementActionOnReaction forced to true for action-consuming 'clash'
    const persistedTracker = fields?.['arena.turnTracker'] as {
      entries: Array<{ refId: string; actionsUsed: number }>;
    };
    expect(
      persistedTracker.entries.find((e) => e.refId === 'player-1:p1-mon-a')?.actionsUsed,
    ).toBe(1);

    // Spoofed logEntry omitted -> auto-generated reaction log used instead
    const persistedLog = fields?.['arena.combatLog'] as Array<{
      kind: string;
      text: string;
    }>;
    expect(persistedLog[0]?.kind).toBe('reaction');
    expect(persistedLog[0]?.text).not.toContain('SPOOFED_MASTER_MARKER');
  });

  it('omits clashDamageToAttacker when choice is not clash', async () => {
    const activeRoom = makeBattleRoom('active');
    const getLastFields = setupMockRoomTx(activeRoom);

    const res = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'intent_react_dodge',
        kind: 'arena_resolve_pending_reaction_by_id',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 1700000002050,
        payload: {
          resolution: {
            promptId: 'react_1',
            status: 'resolved',
            choice: 'dodge',
            reactionSuccesses: 4,
            clashDamageToAttacker: 3,
          },
        },
      },
      activeRoom,
    );

    expect(res.ok).toBe(true);
    const fields = getLastFields();
    const persistedQueue = fields?.['arena.pendingReactions'] as Array<{
      clashDamageToAttacker?: number;
    }>;
    expect(persistedQueue[0]?.clashDamageToAttacker).toBeUndefined();
  });

  it('strips privileged logEntry and attributes safe logEntry in arena_set_pending_reaction(s)', async () => {
    const activeRoom = makeBattleRoom('active');
    activeRoom.arena.attackerId = 'player-1:p1-mon-a';
    activeRoom.arena.defenderId = 'player-2:p2-mon-a';
    const getLastFields = setupMockRoomTx(activeRoom);

    const prompt = {
      id: 'react_new_1',
      batchId: 'batch_new_1',
      attackerRefId: 'player-1:p1-mon-a',
      attackerName: 'Sparky',
      defenderRefId: 'player-2:p2-mon-a',
      defenderName: 'Staryu',
      moveId: 'thunder-shock',
      moveName: 'Tuonoshock',
      accuracySuccesses: 2,
      isNeverMiss: false,
      status: 'pending' as const,
      createdAt: 1700000002100,
    };

    // 1. Privileged logEntry is stripped (arena.combatLog not updated)
    const spoofRes = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'intent_set_react_spoof',
        kind: 'arena_set_pending_reaction',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 1700000002101,
        payload: {
          prompt,
          logEntry: { kind: 'capture', text: 'SPOOFED_SET_REACTION_LOG' },
        },
      },
      activeRoom,
    );
    expect(spoofRes.ok).toBe(true);
    expect(getLastFields()?.['arena.combatLog']).toBeUndefined();

    // 2. Safe logEntry in arena_set_pending_reactions is attributed to actor.trainerName
    const safeRes = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'intent_set_reacts_safe',
        kind: 'arena_set_pending_reactions',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 1700000002102,
        payload: {
          prompts: [prompt],
          logEntry: { kind: 'reaction', text: 'Attesa reazione su Tuonoshock' },
        },
      },
      activeRoom,
    );
    expect(safeRes.ok).toBe(true);
    const persistedLog = getLastFields()?.['arena.combatLog'] as Array<{
      kind: string;
      text: string;
    }>;
    expect(persistedLog[0]?.kind).toBe('reaction');
    expect(persistedLog[0]?.text).toBe('Ash: Attesa reazione su Tuonoshock');
  });

  it('rejects privileged arena_append_log kinds while idle, allows combat kinds only in active battles, and sanitizes, caps at 600 bytes, and attributes logs', async () => {
    const idleRoom = makeBattleRoom('idle');
    const getLastFields = setupMockRoomTx(idleRoom);

    for (const badKind of ['capture', 'damage', 'ko', 'attack', 'status', 'round']) {
      const res = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: `intent_log_bad_${badKind}`,
          kind: 'arena_append_log',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000003000,
          payload: { kind: badKind, text: `SPOOFED_LOG_MARKER: ${'A'.repeat(2000)}` },
        },
        idleRoom,
      );
      expect(res.ok).toBe(false);
    }

    // Safe kind while idle: strips control chars, caps at 600 UTF-8 bytes, attributes to Ash
    const okRes = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'intent_log_ok_1',
        kind: 'arena_append_log',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 1700000003001,
        payload: {
          kind: 'info',
          text: `Usa\n\tPozione\u0000 ${'B'.repeat(700)}`,
        },
      },
      idleRoom,
    );
    expect(okRes.ok).toBe(true);
    const log1Entries = getLastFields()?.['arena.combatLog'] as
      | Array<{ kind: string; text: string }>
      | undefined;
    const log1 = log1Entries?.[0];
    expect(log1?.kind).toBe('info');
    expect(log1?.text.startsWith('Ash: ')).toBe(true);
    expect(log1?.text.length).toBeGreaterThan(240);
    expect(new TextEncoder().encode(log1?.text ?? '').length).toBeLessThanOrEqual(600);
    expect(log1?.text).not.toMatch(/[\n\t\r\0]/);

    // Already-attributed text is not double-prefixed
    const alreadyAttrRes = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'intent_log_ok_2',
        kind: 'arena_append_log',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 1700000003002,
        payload: {
          kind: 'check',
          text: 'Ash: Prova Atletica riuscita (3 successi)',
        },
      },
      idleRoom,
    );
    expect(alreadyAttrRes.ok).toBe(true);
    const log2Entries = getLastFields()?.['arena.combatLog'] as
      | Array<{ kind: string; text: string }>
      | undefined;
    const log2 = log2Entries?.[0];
    expect(log2?.kind).toBe('check');
    expect(log2?.text).toBe('Ash: Prova Atletica riuscita (3 successi)');

    // Active battle: allows attack, damage, status, capture (including >240-byte Italian text)
    const activeRoom = makeBattleRoom('active');
    const getLastActiveFields = setupMockRoomTx(activeRoom);
    const multiByteItalianBody =
      'Pikachu usa Fulmine • Colpo critico! Efficacia: Super efficace → più danni e paralisi confermata, così l’avversario è già in difficoltà per il turno successivo. '.repeat(
        2,
      );
    expect(new TextEncoder().encode(multiByteItalianBody).length).toBeGreaterThan(240);
    expect(new TextEncoder().encode(multiByteItalianBody).length).toBeLessThan(550);

    for (const activeKind of ['attack', 'damage', 'status', 'capture'] as const) {
      const res = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: `intent_log_active_${activeKind}`,
          kind: 'arena_append_log',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000003010,
          payload: { kind: activeKind, text: multiByteItalianBody },
        },
        activeRoom,
      );
      expect(res.ok).toBe(true);
      const entries = getLastActiveFields()?.['arena.combatLog'] as
        | Array<{ kind: string; text: string }>
        | undefined;
      expect(entries?.[0]?.kind).toBe(activeKind);
      expect(entries?.[0]?.text.startsWith('Ash: ')).toBe(true);
      expect(
        new TextEncoder().encode(entries?.[0]?.text ?? '').length,
      ).toBeLessThanOrEqual(600);
    }

    // Active battle still rejects Master-only round and ko kinds
    for (const forbiddenKind of ['round', 'ko']) {
      const res = await validateAndApplyRoomIntent(
        'SUBC-1001',
        {
          id: `intent_log_active_bad_${forbiddenKind}`,
          kind: 'arena_append_log',
          playerId: 'player-1',
          authUid: 'uid-player-1',
          status: 'pending',
          createdAt: 1700000003020,
          payload: { kind: forbiddenKind, text: 'Forged master log' },
        },
        activeRoom,
      );
      expect(res.ok).toBe(false);
    }
  });

  it('guards arena_adjust_combatant_actions against idle battle, non-object options, negative delta, and unbounded increments', async () => {
    const idleRoom = makeBattleRoom('idle');
    setupMockRoomTx(idleRoom);

    // 1. Negative delta while idle -> rejected
    const idleNegRes = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'intent_actions_reset_idle',
        kind: 'arena_adjust_combatant_actions',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 1700000004000,
        payload: { refId: 'player-1:p1-mon-a', options: { delta: -999 } },
      },
      idleRoom,
    );
    expect(idleNegRes.ok).toBe(false);

    // 2. Positive delta while idle -> rejected
    const idlePosRes = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'intent_actions_pos_idle',
        kind: 'arena_adjust_combatant_actions',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 1700000004001,
        payload: { refId: 'player-1:p1-mon-a', options: { delta: 1 } },
      },
      idleRoom,
    );
    expect(idlePosRes.ok).toBe(false);

    const activeRoom = makeBattleRoom('active');
    const getLastFields = setupMockRoomTx(activeRoom);

    // 3. Non-object options -> rejected
    const badOptsRes = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'intent_actions_bad_opts',
        kind: 'arena_adjust_combatant_actions',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 1700000004002,
        payload: { refId: 'player-1:p1-mon-a', options: ['invalid'] },
      },
      activeRoom,
    );
    expect(badOptsRes.ok).toBe(false);

    // 4. Negative delta while active -> rejected
    const activeNegRes = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'intent_actions_neg_active',
        kind: 'arena_adjust_combatant_actions',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 1700000004003,
        payload: { refId: 'player-1:p1-mon-a', options: { delta: -2 } },
      },
      activeRoom,
    );
    expect(activeNegRes.ok).toBe(false);

    // 5. Unbounded positive count/delta while active -> clamped to 5
    const clampedRes = await validateAndApplyRoomIntent(
      'SUBC-1001',
      {
        id: 'intent_actions_clamped',
        kind: 'arena_adjust_combatant_actions',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        createdAt: 1700000004004,
        payload: { refId: 'player-1:p1-mon-a', options: { count: 999 } },
      },
      activeRoom,
    );
    expect(clampedRes.ok).toBe(true);
    const tracker = getLastFields()?.['arena.turnTracker'] as {
      entries: Array<{ refId: string; actionsUsed: number }>;
    };
    expect(
      tracker.entries.find((e) => e.refId === 'player-1:p1-mon-a')?.actionsUsed,
    ).toBe(5);
  });

  it('firestore.rules enforces payload bounds for arena_resolve_pending_reaction_by_id, arena_append_log, and arena_adjust_combatant_actions', () => {
    expect(firestoreRulesText).toContain("kind != 'arena_adjust_combatant_actions'");
    expect(firestoreRulesText).toContain('payload.options is map');
    expect(firestoreRulesText).toContain("kind != 'arena_resolve_pending_reaction_by_id'");
    expect(firestoreRulesText).toContain('payload.resolution is map');
    expect(firestoreRulesText).toContain("kind != 'arena_append_log'");
    expect(firestoreRulesText).toContain('payload.text.size() <= 600');
    expect(firestoreRulesText).toContain(
      "payload.kind in ['info', 'check', 'reaction', 'attack', 'damage', 'status', 'capture']",
    );
  });
});

describe('targeted player-ID hydration across hot-path transactions (6-player room)', () => {
  const ROOM_CODE = 'PERF-6001';

  function createSixPlayerSubcollectionHarness(options?: {
    roomMutator?: (room: RoomDocument) => void;
    secretsDoc?: Record<string, unknown> | null;
    delayRootAndSecrets?: boolean;
  }) {
    const room = buildFreshRoomDocument({
      roomCode: ROOM_CODE,
      hostId: 'master-host',
      masterUid: 'uid-master',
      trainerName: 'Prof. Oak',
      trainerRank: 'master',
      defenseMode: 'videogame',
      patchId: 'init-perf-6',
      now: 1000,
    });

    const subcollectionPlayers: Record<string, RoomPlayerEntry> = {};
    for (let i = 1; i <= 6; i += 1) {
      const pid = `p${i}`;
      subcollectionPlayers[pid] = {
        playerId: pid,
        authUid: `uid-${pid}`,
        trainerName: `Trainer ${i}`,
        trainerRank: 'rookie',
        role: 'player',
        team: [
          makePokemon(`${pid}-mon-a`, `MonA-${i}`),
          makePokemon(`${pid}-mon-b`, `MonB-${i}`),
        ],
        pcBox: [],
        inventory: { potion: 2 },
        money: 500,
        joinedAt: 1000 + i,
        updatedAt: 1000 + i,
        lastPatchId: `${pid}-init`,
      };
    }

    room.players = {};
    room.wildRoster = [makePokemon('wild-1', 'Rattata Selvatico')];
    room.npcRoster = [
      {
        id: 'npc-1',
        name: 'Bullo',
        title: 'Allenatore',
        rank: 'rookie',
        team: [makePokemon('npc-mon-1', 'Zubat PNG')],
      },
    ];
    room.arena.attackerId = 'p1:p1-mon-a';
    room.arena.defenderId = 'p2:p2-mon-a';

    options?.roomMutator?.(room);

    const readPaths: string[] = [];
    const txUpdateCalls: Array<{ path: string; fields: Record<string, unknown> }> = [];
    const txSetCalls: Array<{ path: string; data: unknown }> = [];

    firestoreMocks.getDocs.mockResolvedValue({
      docs: Object.entries(subcollectionPlayers).map(([id, entry]) => ({
        id,
        data: () => structuredClone(entry),
      })),
    });

    let concurrentInFlight = 0;
    let maxConcurrentRootSecrets = 0;

    firestoreMocks.runTransaction.mockImplementation(
      async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          get: vi.fn(async (ref: { path?: string }) => {
            const path = ref?.path ?? '';
            readPaths.push(path);

            if (
              options?.delayRootAndSecrets &&
              (path === `rooms/${ROOM_CODE}` ||
                path === `rooms/${ROOM_CODE}/masterPrivate/mapSecrets`)
            ) {
              concurrentInFlight += 1;
              maxConcurrentRootSecrets = Math.max(
                maxConcurrentRootSecrets,
                concurrentInFlight,
              );
              await new Promise((resolve) => setTimeout(resolve, 10));
              concurrentInFlight -= 1;
            }

            if (path === `rooms/${ROOM_CODE}`) {
              return { exists: () => true, data: () => structuredClone(room) };
            }
            if (path === `rooms/${ROOM_CODE}/masterPrivate/mapSecrets`) {
              if (options?.secretsDoc) {
                return {
                  exists: () => true,
                  data: () => structuredClone(options.secretsDoc),
                };
              }
              return { exists: () => false, data: () => undefined };
            }
            const prefix = `rooms/${ROOM_CODE}/players/`;
            if (path.startsWith(prefix)) {
              const pid = path.slice(prefix.length);
              const entry = subcollectionPlayers[pid];
              return entry
                ? { exists: () => true, data: () => structuredClone(entry) }
                : { exists: () => false, data: () => undefined };
            }
            return { exists: () => false, data: () => undefined };
          }),
          update: vi.fn((ref: { path?: string }, fields: Record<string, unknown>) => {
            txUpdateCalls.push({ path: ref?.path ?? '', fields });
          }),
          set: vi.fn((ref: { path?: string }, data: unknown) => {
            txSetCalls.push({ path: ref?.path ?? '', data });
          }),
        };
        return cb(tx);
      },
    );

    return {
      room,
      subcollectionPlayers,
      readPaths,
      txUpdateCalls,
      txSetCalls,
      getMaxConcurrentRootSecrets: () => maxConcurrentRootSecrets,
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('patchRoomPokemonTransaction reads 1 player for player ref, 0 for wild/npc, and falls back only for bare unprefixed ref', async () => {
    // 1. Player ref: 0 getDocs, 1 + 1 = 2 tx.get
    const hPlayer = createSixPlayerSubcollectionHarness();
    await patchRoomPokemonTransaction(
      ROOM_CODE,
      'p1:p1-mon-a',
      (p) => ({ ...p, currentHp: 6 }),
      'patch-p1',
    );
    expect(firestoreMocks.getDocs).not.toHaveBeenCalled();
    expect(hPlayer.readPaths).toEqual([
      `rooms/${ROOM_CODE}`,
      `rooms/${ROOM_CODE}/players/p1`,
    ]);
    expect(
      hPlayer.txUpdateCalls.some(
        (c) => c.path === `rooms/${ROOM_CODE}/players/p1`,
      ),
    ).toBe(true);

    // 2. Wild ref: 0 getDocs, 1 + 0 = 1 tx.get
    vi.clearAllMocks();
    const hWild = createSixPlayerSubcollectionHarness();
    await patchRoomPokemonTransaction(
      ROOM_CODE,
      'wild:wild-1',
      (p) => ({ ...p, currentHp: 5 }),
      'patch-wild',
    );
    expect(firestoreMocks.getDocs).not.toHaveBeenCalled();
    expect(hWild.readPaths).toEqual([`rooms/${ROOM_CODE}`]);

    // 3. NPC ref: 0 getDocs, 1 + 0 = 1 tx.get
    vi.clearAllMocks();
    const hNpc = createSixPlayerSubcollectionHarness();
    await patchRoomPokemonTransaction(
      ROOM_CODE,
      'npc:npc-mon-1',
      (p) => ({ ...p, currentHp: 4 }),
      'patch-npc',
    );
    expect(firestoreMocks.getDocs).not.toHaveBeenCalled();
    expect(hNpc.readPaths).toEqual([`rooms/${ROOM_CODE}`]);

    // 4. Bare unprefixed legacy ref: falls back to getDocs and updates matching player
    vi.clearAllMocks();
    const hBare = createSixPlayerSubcollectionHarness();
    await patchRoomPokemonTransaction(
      ROOM_CODE,
      'p4-mon-a',
      (p) => ({ ...p, currentHp: 3 }),
      'patch-bare',
    );
    expect(firestoreMocks.getDocs).toHaveBeenCalledTimes(1);
    expect(
      hBare.txUpdateCalls.some(
        (c) => c.path === `rooms/${ROOM_CODE}/players/p4`,
      ),
    ).toBe(true);
  });

  it('patchRoomMapTokenWithSheetTransaction reads ref and secretsRef in parallel, skips getDocs for prefixed refs, and reads 1 or 0 player docs', async () => {
    const makeMapRoom = (room: RoomDocument) => {
      const tokenPlayer: MapToken = {
        id: 'tok-p1',
        kind: 'pokemon',
        name: 'MonA-1',
        affiliation: 'ally',
        ownerPlayerId: 'p1',
        x: 2,
        y: 2,
        size: 1,
        currentHp: 10,
        maxHp: 10,
        movementCells: 4,
        initiative: 8,
        statuses: [],
      };
      const tokenWild: MapToken = {
        id: 'tok-wild',
        kind: 'pokemon',
        name: 'Rattata',
        affiliation: 'enemy',
        x: 4,
        y: 4,
        size: 1,
        currentHp: 10,
        maxHp: 10,
        movementCells: 4,
        initiative: 6,
        statuses: [],
      };
      const scene: RoomMapScene = {
        id: 'scene-1',
        name: 'Arena',
        mode: 'tactical',
        backgroundKind: 'preset',
        presetId: 'blank-grid',
        aspectRatio: 1.5,
        showGrid: true,
        snapToGrid: true,
        gridCols: 10,
        gridRows: 10,
        metersPerCell: 1.5,
        terrain: {},
        fogEnabled: false,
        fogCells: [],
        tokens: [tokenPlayer, tokenWild],
        hotspots: [],
        updatedAt: 1000,
      };
      room.mapState = normalizeRoomMapState({
        activeMapId: 'scene-1',
        maps: [scene],
        pings: [],
        round: 1,
        updatedAt: 1000,
      });
    };

    const masterActor = { role: 'master' as const, uid: 'uid-master' };

    // 1. Player Pokemon token (publicOnly: false): 0 getDocs, 2 + 1 = 3 tx.get, parallel ref + secretsRef
    const hPlayer = createSixPlayerSubcollectionHarness({
      roomMutator: makeMapRoom,
      secretsDoc: { version: 1, scenes: {}, updatedAt: 1000 },
      delayRootAndSecrets: true,
    });
    const resPlayer = await patchRoomMapTokenWithSheetTransaction(
      ROOM_CODE,
      'scene-1',
      'tok-p1',
      { currentHp: 7 },
      { kind: 'pokemon', refId: 'p1:p1-mon-a', patch: { currentHp: 7 } },
      masterActor,
    );
    expect(resPlayer.ok).toBe(true);
    expect(firestoreMocks.getDocs).not.toHaveBeenCalled();
    expect(hPlayer.getMaxConcurrentRootSecrets()).toBe(2);
    expect(hPlayer.readPaths).toEqual([
      `rooms/${ROOM_CODE}`,
      `rooms/${ROOM_CODE}/masterPrivate/mapSecrets`,
      `rooms/${ROOM_CODE}/players/p1`,
    ]);

    // 2. Wild Pokemon token (publicOnly: false): 0 getDocs, 2 + 0 = 2 tx.get
    vi.clearAllMocks();
    const hWild = createSixPlayerSubcollectionHarness({
      roomMutator: makeMapRoom,
      secretsDoc: { version: 1, scenes: {}, updatedAt: 1000 },
    });
    const resWild = await patchRoomMapTokenWithSheetTransaction(
      ROOM_CODE,
      'scene-1',
      'tok-wild',
      { currentHp: 6 },
      { kind: 'pokemon', refId: 'wild:wild-1', patch: { currentHp: 6 } },
      masterActor,
    );
    expect(resWild.ok).toBe(true);
    expect(firestoreMocks.getDocs).not.toHaveBeenCalled();
    expect(hWild.readPaths).toEqual([
      `rooms/${ROOM_CODE}`,
      `rooms/${ROOM_CODE}/masterPrivate/mapSecrets`,
    ]);

    // 3. Player Pokemon token (publicOnly: true): 0 getDocs, 1 + 1 = 2 tx.get
    vi.clearAllMocks();
    const hPublic = createSixPlayerSubcollectionHarness({
      roomMutator: makeMapRoom,
    });
    const resPublic = await patchRoomMapTokenWithSheetTransaction(
      ROOM_CODE,
      'scene-1',
      'tok-p1',
      { currentHp: 5 },
      { kind: 'pokemon', refId: 'p1:p1-mon-a', patch: { currentHp: 5 } },
      masterActor,
      { publicOnly: true },
    );
    expect(resPublic.ok).toBe(true);
    expect(firestoreMocks.getDocs).not.toHaveBeenCalled();
    expect(hPublic.readPaths).toEqual([
      `rooms/${ROOM_CODE}`,
      `rooms/${ROOM_CODE}/players/p1`,
    ]);

    // 4. Bare unprefixed refId fallback: calls getDocs and updates matching player
    vi.clearAllMocks();
    const hBare = createSixPlayerSubcollectionHarness({
      roomMutator: makeMapRoom,
    });
    const resBare = await patchRoomMapTokenWithSheetTransaction(
      ROOM_CODE,
      'scene-1',
      'tok-p1',
      { currentHp: 4 },
      { kind: 'pokemon', refId: 'p4-mon-a', patch: { currentHp: 4 } },
      masterActor,
    );
    expect(resBare.ok).toBe(true);
    expect(firestoreMocks.getDocs).toHaveBeenCalledTimes(1);
    expect(
      hBare.txUpdateCalls.some(
        (c) => c.path === `rooms/${ROOM_CODE}/players/p4`,
      ),
    ).toBe(true);
  });

  it('all 7 combat transactions make 0 getDocs calls and read only active/payload/validating players (1 + K) in a 6-player room', async () => {
    // 1. commitRoomCombatHitResolutionTransaction (p1 vs p2 active -> 1 + 2 = 3 reads)
    const hHit = createSixPlayerSubcollectionHarness();
    const hitRes = await commitRoomCombatHitResolutionTransaction(
      ROOM_CODE,
      {
        attackerPokemon: {
          ...hHit.subcollectionPlayers.p1.team[0],
          currentHp: 9,
        },
        defenderPokemon: {
          ...hHit.subcollectionPlayers.p2.team[0],
          currentHp: 6,
        },
      },
      'hit-perf',
    );
    expect(hitRes).not.toBeNull();
    expect(firestoreMocks.getDocs).not.toHaveBeenCalled();
    expect(hHit.readPaths).toHaveLength(3);
    expect(hHit.readPaths).toEqual(
      expect.arrayContaining([
        `rooms/${ROOM_CODE}`,
        `rooms/${ROOM_CODE}/players/p1`,
        `rooms/${ROOM_CODE}/players/p2`,
      ]),
    );

    // 2. commitRoomCombatantSwitchTransaction (p1 switches to p1-mon-b -> 1 + 2 = 3 reads)
    vi.clearAllMocks();
    const hSwitch = createSixPlayerSubcollectionHarness();
    const switchRes = await commitRoomCombatantSwitchTransaction(
      ROOM_CODE,
      {
        side: 'attacker',
        nextRefId: 'p1:p1-mon-b',
      },
      'switch-perf',
    );
    expect(switchRes).not.toBeNull();
    expect(firestoreMocks.getDocs).not.toHaveBeenCalled();
    expect(hSwitch.readPaths).toHaveLength(3);
    expect(hSwitch.readPaths).toEqual(
      expect.arrayContaining([
        `rooms/${ROOM_CODE}`,
        `rooms/${ROOM_CODE}/players/p1`,
        `rooms/${ROOM_CODE}/players/p2`,
      ]),
    );

    // 3. commitRoomEndRoundTransaction (p1 vs p2 active -> 1 + 2 = 3 reads)
    vi.clearAllMocks();
    const hEndRound = createSixPlayerSubcollectionHarness();
    const endRoundRes = await commitRoomEndRoundTransaction(
      ROOM_CODE,
      {
        nextRound: 2,
        updatedPokemons: [
          { ...hEndRound.subcollectionPlayers.p1.team[0], currentHp: 8 },
        ],
      },
      'end-round-perf',
    );
    expect(endRoundRes).not.toBeNull();
    expect(firestoreMocks.getDocs).not.toHaveBeenCalled();
    expect(hEndRound.readPaths).toHaveLength(3);
    expect(hEndRound.readPaths).toEqual(
      expect.arrayContaining([
        `rooms/${ROOM_CODE}`,
        `rooms/${ROOM_CODE}/players/p1`,
        `rooms/${ROOM_CODE}/players/p2`,
      ]),
    );

    // 4. applyRoomEntryAbilityPromptTransaction (p1 intimidate vs p2 -> 1 + 2 = 3 reads)
    vi.clearAllMocks();
    const hEntry = createSixPlayerSubcollectionHarness({
      roomMutator: (r) => {
        r.arena.pendingEntryAbilities = [
          {
            id: 'entry-p1',
            combatantRefId: 'p1:p1-mon-a',
            pokemonId: 'p1-mon-a',
            pokemonName: 'MonA-1',
            side: 'attacker',
            abilityId: 'intimidate',
            abilityNameIt: 'Prepotenza',
            effectKind: 'intimidate',
            summaryIt: 'Riduce la Forza del bersaglio di -1.',
            targetRefId: 'p2:p2-mon-a',
          },
        ];
      },
    });
    const entryRes = await applyRoomEntryAbilityPromptTransaction(
      ROOM_CODE,
      'entry-p1',
    );
    expect(entryRes?.applied).toBe(true);
    expect(firestoreMocks.getDocs).not.toHaveBeenCalled();
    expect(hEntry.readPaths).toHaveLength(3);
    expect(hEntry.readPaths).toEqual(
      expect.arrayContaining([
        `rooms/${ROOM_CODE}`,
        `rooms/${ROOM_CODE}/players/p1`,
        `rooms/${ROOM_CODE}/players/p2`,
      ]),
    );

    // 5. commitRoomMultiTargetCombatHitTransaction (p1 hits p2 + wild -> 1 + 2 = 3 reads)
    vi.clearAllMocks();
    const hMultiHit = createSixPlayerSubcollectionHarness();
    const multiHitRes = await commitRoomMultiTargetCombatHitTransaction(
      ROOM_CODE,
      {
        attackerRefId: 'p1:p1-mon-a',
        logEntries: [],
        targetResolutions: [
          {
            targetRefId: 'p2:p2-mon-a',
            damageDealt: 3,
            koTriggered: false,
            updatedPokemon: {
              ...hMultiHit.subcollectionPlayers.p2.team[0],
              currentHp: 7,
            },
          },
          {
            targetRefId: 'wild:wild-1',
            damageDealt: 2,
            koTriggered: false,
          },
        ],
      },
      'multi-hit-perf',
    );
    expect(multiHitRes).not.toBeNull();
    expect(firestoreMocks.getDocs).not.toHaveBeenCalled();
    expect(hMultiHit.readPaths).toHaveLength(3);
    expect(hMultiHit.readPaths).toEqual(
      expect.arrayContaining([
        `rooms/${ROOM_CODE}`,
        `rooms/${ROOM_CODE}/players/p1`,
        `rooms/${ROOM_CODE}/players/p2`,
      ]),
    );

    // 6. deployRoomMultiKoReplacementsTransaction (p2 replaced by p2-mon-b -> 1 + 2 = 3 reads)
    vi.clearAllMocks();
    const hMultiKo = createSixPlayerSubcollectionHarness();
    const multiKoRes = await deployRoomMultiKoReplacementsTransaction(
      ROOM_CODE,
      {
        replacements: [
          {
            side: 'foe',
            replacedRefId: 'p2:p2-mon-a',
            replacementRefId: 'p2:p2-mon-b',
            replacementDisplayName: 'MonB-2',
            replacementBaseInitiative: 4,
          },
        ],
      },
      'multi-ko-perf',
    );
    expect(multiKoRes).not.toBeNull();
    expect(firestoreMocks.getDocs).not.toHaveBeenCalled();
    expect(hMultiKo.readPaths).toHaveLength(3);
    expect(hMultiKo.readPaths).toEqual(
      expect.arrayContaining([
        `rooms/${ROOM_CODE}`,
        `rooms/${ROOM_CODE}/players/p1`,
        `rooms/${ROOM_CODE}/players/p2`,
      ]),
    );

    // 7. applyRoomBatonPassSwitchTransaction (p1 vs wild:wild-1 -> 1 + 1 = 2 reads)
    vi.clearAllMocks();
    const hBaton = createSixPlayerSubcollectionHarness({
      roomMutator: (r) => {
        r.arena.attackerId = 'p1:p1-mon-a';
        r.arena.defenderId = 'wild:wild-1';
      },
    });
    const batonRes = await applyRoomBatonPassSwitchTransaction(
      ROOM_CODE,
      {
        side: 'attacker',
        outgoingPokemonId: 'p1-mon-a',
        incomingPokemonId: 'p1-mon-b',
        incomingRefId: 'p1:p1-mon-b',
      },
      'baton-perf',
    );
    expect(batonRes).not.toBeNull();
    expect(firestoreMocks.getDocs).not.toHaveBeenCalled();
    expect(hBaton.readPaths).toEqual([
      `rooms/${ROOM_CODE}`,
      `rooms/${ROOM_CODE}/players/p1`,
    ]);
  });

  it('applyBagItemInRoomTransaction hydrates all subcollection players for unrestricted bare targets and skips getDocs when restricted to actor team', async () => {
    const pozioneItem = (itemsData as ItemData[]).find((i) => i.id === 'pozione');
    const pikachuSpecies = (pokedexData as PokemonSpecies[]).find(
      (s) => s.id === 'pikachu',
    );
    expect(pozioneItem).toBeDefined();
    expect(pikachuSpecies).toBeDefined();
    if (!pozioneItem || !pikachuSpecies) return;

    // 1. Master cross-player bare target (restrictToActorTeam: false): hydrates all players and updates p1 + p4
    const hCross = createSixPlayerSubcollectionHarness();
    hCross.subcollectionPlayers.p1!.inventory = { pozione: 3 };
    hCross.subcollectionPlayers.p4!.team[0]!.currentHp = 2;

    const crossRes = await applyBagItemInRoomTransaction(
      ROOM_CODE,
      {
        actorPlayerId: 'p1',
        targetRefId: 'p4-mon-a',
        item: pozioneItem,
        targetSpecies: pikachuSpecies,
        defenseMode: 'videogame',
        consumeFromBag: true,
        restrictToActorTeam: false,
      },
      'bag-cross-p4',
    );
    expect(crossRes.ok).toBe(true);
    expect(crossRes.updatedPokemon?.instanceId).toBe('p4-mon-a');
    expect(crossRes.updatedPokemon?.currentHp).toBeGreaterThan(2);
    expect(crossRes.updatedInventory?.pozione).toBe(2);
    expect(firestoreMocks.getDocs).toHaveBeenCalledTimes(1);
    expect(
      hCross.txUpdateCalls.some(
        (c) => c.path === `rooms/${ROOM_CODE}/players/p4`,
      ),
    ).toBe(true);
    expect(
      hCross.txUpdateCalls.some(
        (c) => c.path === `rooms/${ROOM_CODE}/players/p1`,
      ),
    ).toBe(true);

    // 2. Actor-restricted same-player bare target (restrictToActorTeam: true): 0 getDocs, reads only root + p1
    vi.clearAllMocks();
    const hRestrictedSelf = createSixPlayerSubcollectionHarness();
    hRestrictedSelf.subcollectionPlayers.p1!.inventory = { pozione: 2 };
    hRestrictedSelf.subcollectionPlayers.p1!.team[0]!.currentHp = 2;

    const selfRes = await applyBagItemInRoomTransaction(
      ROOM_CODE,
      {
        actorPlayerId: 'p1',
        targetRefId: 'p1-mon-a',
        item: pozioneItem,
        targetSpecies: pikachuSpecies,
        defenseMode: 'videogame',
        consumeFromBag: true,
        restrictToActorTeam: true,
      },
      'bag-self-p1',
    );
    expect(selfRes.ok).toBe(true);
    expect(selfRes.updatedPokemon?.instanceId).toBe('p1-mon-a');
    expect(selfRes.updatedPokemon?.currentHp).toBeGreaterThan(2);
    expect(selfRes.updatedInventory?.pozione).toBe(1);
    expect(firestoreMocks.getDocs).not.toHaveBeenCalled();
    expect(hRestrictedSelf.readPaths).toEqual([
      `rooms/${ROOM_CODE}`,
      `rooms/${ROOM_CODE}/players/p1`,
    ]);

    // 3. Actor-restricted cross-player bare target (restrictToActorTeam: true): 0 getDocs, fails with 0 writes
    vi.clearAllMocks();
    const hRestrictedOther = createSixPlayerSubcollectionHarness();
    hRestrictedOther.subcollectionPlayers.p1!.inventory = { pozione: 2 };
    hRestrictedOther.subcollectionPlayers.p4!.team[0]!.currentHp = 2;

    const restrictedFailRes = await applyBagItemInRoomTransaction(
      ROOM_CODE,
      {
        actorPlayerId: 'p1',
        targetRefId: 'p4-mon-a',
        item: pozioneItem,
        targetSpecies: pikachuSpecies,
        defenseMode: 'videogame',
        consumeFromBag: true,
        restrictToActorTeam: true,
      },
      'bag-restricted-p4',
    );
    expect(restrictedFailRes.ok).toBe(false);
    expect(firestoreMocks.getDocs).not.toHaveBeenCalled();
    expect(hRestrictedOther.readPaths).toEqual([
      `rooms/${ROOM_CODE}`,
      `rooms/${ROOM_CODE}/players/p1`,
    ]);
    expect(hRestrictedOther.txUpdateCalls).toHaveLength(0);

    // 4. Master wild bare target: heals wildRoster entry and decrements actor inventory
    vi.clearAllMocks();
    const hWild = createSixPlayerSubcollectionHarness({
      roomMutator: (r) => {
        r.wildRoster[0]!.currentHp = 2;
      },
    });
    hWild.subcollectionPlayers.p1!.inventory = { pozione: 2 };

    const wildRes = await applyBagItemInRoomTransaction(
      ROOM_CODE,
      {
        actorPlayerId: 'p1',
        targetRefId: 'wild-1',
        item: pozioneItem,
        targetSpecies: pikachuSpecies,
        defenseMode: 'videogame',
        consumeFromBag: true,
        restrictToActorTeam: false,
      },
      'bag-wild',
    );
    expect(wildRes.ok).toBe(true);
    expect(wildRes.updatedPokemon?.instanceId).toBe('wild-1');
    expect(wildRes.updatedPokemon?.currentHp).toBeGreaterThan(2);
    expect(wildRes.updatedInventory?.pozione).toBe(1);
    expect(
      hWild.txUpdateCalls.some(
        (c) =>
          c.path === `rooms/${ROOM_CODE}` && Array.isArray(c.fields.wildRoster),
      ),
    ).toBe(true);
    expect(
      hWild.txUpdateCalls.some(
        (c) => c.path === `rooms/${ROOM_CODE}/players/p1`,
      ),
    ).toBe(true);

    // 5. Master NPC bare target: heals npcRoster team entry and decrements actor inventory
    vi.clearAllMocks();
    const hNpc = createSixPlayerSubcollectionHarness({
      roomMutator: (r) => {
        r.npcRoster![0]!.team[0]!.currentHp = 2;
      },
    });
    hNpc.subcollectionPlayers.p1!.inventory = { pozione: 2 };

    const npcRes = await applyBagItemInRoomTransaction(
      ROOM_CODE,
      {
        actorPlayerId: 'p1',
        targetRefId: 'npc-mon-1',
        item: pozioneItem,
        targetSpecies: pikachuSpecies,
        defenseMode: 'videogame',
        consumeFromBag: true,
        restrictToActorTeam: false,
      },
      'bag-npc',
    );
    expect(npcRes.ok).toBe(true);
    expect(npcRes.updatedPokemon?.instanceId).toBe('npc-mon-1');
    expect(npcRes.updatedPokemon?.currentHp).toBeGreaterThan(2);
    expect(npcRes.updatedInventory?.pozione).toBe(1);
    expect(
      hNpc.txUpdateCalls.some(
        (c) =>
          c.path === `rooms/${ROOM_CODE}` && Array.isArray(c.fields.npcRoster),
      ),
    ).toBe(true);
    expect(
      hNpc.txUpdateCalls.some(
        (c) => c.path === `rooms/${ROOM_CODE}/players/p1`,
      ),
    ).toBe(true);

    // 6. Missing bare target: returns not-found error and leaves inventory unmutated (0 writes)
    vi.clearAllMocks();
    const hMissing = createSixPlayerSubcollectionHarness();
    hMissing.subcollectionPlayers.p1!.inventory = { pozione: 2 };

    const missingRes = await applyBagItemInRoomTransaction(
      ROOM_CODE,
      {
        actorPlayerId: 'p1',
        targetRefId: 'does-not-exist',
        item: pozioneItem,
        targetSpecies: pikachuSpecies,
        defenseMode: 'videogame',
        consumeFromBag: true,
        restrictToActorTeam: false,
      },
      'bag-missing',
    );
    expect(missingRes).toEqual({
      ok: false,
      messageIt: 'Pokémon bersaglio non trovato nella Stanza.',
    });
    expect(firestoreMocks.getDocs).toHaveBeenCalledTimes(1);
    expect(hMissing.txUpdateCalls).toHaveLength(0);
  });

  describe('Transactional root playerIds index, error propagation & root-write guard', () => {
    it('fetchRoomSubcollectionPlayerIds throws on getDocs errors instead of silently returning []', async () => {
      const err = Object.assign(new Error('Firestore unavailable'), {
        code: 'unavailable',
      });
      firestoreMocks.getDocs.mockRejectedValueOnce(err);
      await expect(fetchRoomSubcollectionPlayerIds('SUBC-1001')).rejects.toBe(err);
    });

    it('applyRoomTransactionUpdate fails fast and never writes a non-Master subcollection player onto /rooms/{code}', () => {
      const room = makeRoom();
      // Root room doc only has master-host in `players`
      const rawRoomDoc: RoomDocument = {
        ...room,
        players: { 'master-host': room.players['master-host'] },
        playerIds: ['master-host', 'plr_sub_only'],
      };
      const txUpdate = vi.fn();
      const txSet = vi.fn();
      const tx = { update: txUpdate, set: txSet } as unknown as Parameters<
        typeof applyRoomTransactionUpdate
      >[0];
      const roomRef = { type: 'document', path: 'rooms/SUBC-1001' } as unknown as Parameters<
        typeof applyRoomTransactionUpdate
      >[1];

      // 1. Unhydrated subcollection-only player MUST fail fast and never write to root
      expect(() =>
        applyRoomTransactionUpdate(
          tx,
          roomRef,
          { 'players.plr_sub_only.money': 999, updatedAt: 2000 },
          {
            code: 'SUBC-1001',
            rawRoomDoc,
            roomDoc: rawRoomDoc,
            subcollectionPlayerIds: new Set(['master-host']),
          },
        ),
      ).toThrow(/non è stato idratato/);
      expect(txUpdate).not.toHaveBeenCalled();
      expect(txSet).not.toHaveBeenCalled();

      // 2. Hydrated subcollection player routes to /players/{pid} and never writes players.<pid>.* to root
      applyRoomTransactionUpdate(
        tx,
        roomRef,
        { 'players.plr_sub_only.money': 999, updatedAt: 2000 },
        {
          code: 'SUBC-1001',
          rawRoomDoc,
          roomDoc: rawRoomDoc,
          subcollectionPlayerIds: new Set(['master-host', 'plr_sub_only']),
        },
      );
      expect(txUpdate).toHaveBeenCalledTimes(1);
      expect((txUpdate.mock.calls[0][0] as { path: string }).path).toBe(
        'rooms/SUBC-1001/players/plr_sub_only',
      );
      expect(txUpdate.mock.calls[0][1]).toEqual({ money: 999 });

      // 3. Legacy root-only player (present in rawRoomDoc.players) still writes to root
      txUpdate.mockClear();
      applyRoomTransactionUpdate(
        tx,
        roomRef,
        { 'players.master-host.money': 777, updatedAt: 2001 },
        {
          code: 'SUBC-1001',
          rawRoomDoc,
          roomDoc: rawRoomDoc,
          subcollectionPlayerIds: new Set(),
        },
      );
      expect(txUpdate).toHaveBeenCalledTimes(1);
      expect((txUpdate.mock.calls[0][0] as { path: string }).path).toBe(
        'rooms/SUBC-1001',
      );
      expect(txUpdate.mock.calls[0][1]).toEqual({
        'players.master-host.money': 777,
        updatedAt: 2001,
      });
    });

    it('concurrent joinLiveRoom calls serialize on root playerIds and reject duplicate trainer names', async () => {
      const base = makeRoom();
      const rootState: RoomDocument = {
        ...base,
        players: { 'master-host': base.players['master-host'] },
        playerIds: ['master-host'],
      };
      const subState = new Map<string, RoomPlayerEntry>([
        ['master-host', base.players['master-host']],
      ]);

      // Simulate stale Wave 1 prefetch returning only master-host for BOTH concurrent joins
      firestoreMocks.getDocs.mockResolvedValue({
        docs: [{ id: 'master-host', data: () => subState.get('master-host') }],
      });

      firestoreMocks.runTransaction.mockImplementation(async (_db, cb) =>
        cb({
          get: async (ref: { path: string }) => {
            if (ref.path === 'rooms/SUBC-1001') {
              return { exists: () => true, data: () => structuredClone(rootState) };
            }
            const prefix = 'rooms/SUBC-1001/players/';
            if (ref.path.startsWith(prefix)) {
              const pid = ref.path.slice(prefix.length);
              const entry = subState.get(pid);
              return {
                exists: () => entry !== undefined,
                data: () => (entry ? structuredClone(entry) : undefined),
              };
            }
            return { exists: () => false, data: () => undefined };
          },
          set: (ref: { path: string }, data: RoomPlayerEntry) => {
            const prefix = 'rooms/SUBC-1001/players/';
            if (ref.path.startsWith(prefix)) {
              subState.set(ref.path.slice(prefix.length), structuredClone(data));
            }
          },
          update: (ref: { path: string }, patch: Record<string, unknown>) => {
            if (ref.path === 'rooms/SUBC-1001' && Array.isArray(patch.playerIds)) {
              rootState.playerIds = [...(patch.playerIds as string[])];
            }
          },
        }),
      );

      // First player joins as "Brock" and commits playerIds update
      authMocks.authInstance.currentUser = { uid: 'uid-brock-1' };
      const firstJoin = await joinLiveRoom({
        roomCode: 'SUBC-1001',
        playerId: 'local-1',
        trainerName: 'Brock',
        trainerRank: 'rookie',
      });
      expect(firstJoin.ok).toBe(true);
      expect(rootState.playerIds).toEqual(['master-host', 'plr_uid-brock-1']);

      // Second player joins with the same name "Brock" despite stale Wave 1 prefetch:
      // Wave 2 reads plr_uid-brock-1 from rootState.playerIds and rejects the duplicate name!
      authMocks.authInstance.currentUser = { uid: 'uid-brock-2' };
      await expect(
        joinLiveRoom({
          roomCode: 'SUBC-1001',
          playerId: 'local-2',
          trainerName: 'Brock',
          trainerRank: 'rookie',
        }),
      ).rejects.toThrow(PLAYER_AUTH_MISMATCH_ERROR);
      expect(rootState.playerIds).toEqual(['master-host', 'plr_uid-brock-1']);
      expect(subState.has('plr_uid-brock-2')).toBe(false);
    });

    it('joinLiveRoom rejects new non-Master join when room has reached the 20-player playerIds cap', async () => {
      const base = makeRoom();
      const fullIds = Array.from({ length: 20 }, (_, i) => `plr_full_${i}`);
      const rootState: RoomDocument = {
        ...base,
        players: { 'master-host': base.players['master-host'] },
        playerIds: fullIds,
      };
      firestoreMocks.getDocs.mockResolvedValue({ docs: [] });
      const txUpdate = vi.fn();
      const txSet = vi.fn();
      firestoreMocks.runTransaction.mockImplementationOnce(async (_db, cb) =>
        cb({
          get: async (ref: { path: string }) => {
            if (ref.path === 'rooms/SUBC-1001') {
              return { exists: () => true, data: () => structuredClone(rootState) };
            }
            return { exists: () => false, data: () => undefined };
          },
          set: txSet,
          update: txUpdate,
        }),
      );

      authMocks.authInstance.currentUser = { uid: 'uid-player-21' };
      await expect(
        joinLiveRoom({
          roomCode: 'SUBC-1001',
          playerId: 'local-21',
          trainerName: 'Player21',
          trainerRank: 'rookie',
        }),
      ).rejects.toThrow(/20 giocatori/);
      expect(txUpdate).not.toHaveBeenCalled();
      expect(txSet).not.toHaveBeenCalled();
    });
  });
});


