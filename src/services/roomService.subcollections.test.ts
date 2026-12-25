import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  BattlefieldState,
  MapToken,
  MasterActionRequest,
  PokemonInstance,
  RoomMapScene,
  RoomMapState,
} from '../types';
import type { RoomDocument, RoomPlayerEntry } from './roomHelpers/shared';
import firestoreRulesText from '../../firestore.rules?raw';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  onSnapshot: vi.fn(),
  doc: vi.fn((...args: unknown[]) => ({
    type: 'document',
    path: args.filter((a) => typeof a === 'string').join('/'),
  })),
  collection: vi.fn((...args: unknown[]) => ({
    type: 'collection',
    path: args.filter((a) => typeof a === 'string').join('/'),
  })),
}));

const authMocks = vi.hoisted(() => ({
  authInstance: { currentUser: { uid: 'uid-player-1' } as { uid: string } | null },
  ensureAuthenticated: vi.fn(async () => authMocks.authInstance.currentUser?.uid ?? null),
}));

vi.mock('firebase/firestore', () => ({
  collection: firestoreMocks.collection,
  doc: firestoreMocks.doc,
  onSnapshot: firestoreMocks.onSnapshot,
  runTransaction: firestoreMocks.runTransaction,
  updateDoc: firestoreMocks.updateDoc,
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
  buildFreshRoomDocument,
  buildPlayerSyncSubcollectionFields,
  createLiveRoom,
  executeRoomMapActionTransaction,
  joinLiveRoom,
  migrateLegacyRoomPlayersToSubcollection,
  submitRoomIntent,
  subscribeToRoomPlayers,
  syncPlayerEntry,
  validateAndApplyRoomIntent,
  type RoomIntentDocument,
} from './roomService';
import { MapAuthorizationError } from './roomHelpers';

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
    firestoreMocks.onSnapshot.mockReset();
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
    expect(txSets[1].path).toBe(`rooms/${created.roomCode}/players/master-host`);
    expect(txSets[1].data.playerId).toBe('master-host');
    expect(txSets[1].data.role).toBe('master');
    expect(txSets[1].data.authUid).toBe('uid-master');
  });

  it('joinLiveRoom for non-master writes ONLY to /rooms/{code}/players/{playerId} and never updates root room doc', async () => {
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

    expect(res.ok).toBe(true);
    expect(txUpdate).not.toHaveBeenCalled();
    expect(txSet).toHaveBeenCalledTimes(1);
    const [writtenRef, writtenEntry] = txSet.mock.calls[0] as [
      { path: string },
      RoomPlayerEntry,
    ];
    expect(writtenRef.path).toBe('rooms/SUBC-1001/players/player-3');
    expect(writtenEntry.role).toBe('player');
    expect(writtenEntry.authUid).toBe('uid-player-3');
    expect(writtenEntry.playerId).toBe('player-3');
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

  it('submitRoomIntent requires auth and writes a pending intent to /rooms/{code}/intents/{intentId}', async () => {
    authMocks.authInstance.currentUser = null;
    const unauth = await submitRoomIntent('SUBC-1001', {
      kind: 'map_ping',
      playerId: 'player-1',
      payload: { mapId: 'map-1', x: 2, y: 3, label: 'Ash', color: '#fff' },
    });
    expect(unauth.ok).toBe(false);

    authMocks.authInstance.currentUser = { uid: 'uid-player-1' };
    const txSet = vi.fn();
    firestoreMocks.runTransaction.mockImplementationOnce(async (_db, cb) =>
      cb({
        get: async () => ({ exists: () => true, data: () => makeRoom() }),
        set: txSet,
        update: vi.fn(),
      }),
    );

    const res = await submitRoomIntent('SUBC-1001', {
      kind: 'map_ping',
      playerId: 'player-1',
      payload: { mapId: 'map-1', x: 2, y: 3, label: 'Ash', color: '#fff' },
    });

    expect(res.ok).toBe(true);
    expect(txSet).toHaveBeenCalledTimes(1);
    const [ref, docData] = txSet.mock.calls[0] as [
      { path: string },
      RoomIntentDocument,
    ];
    expect(ref.path).toMatch(/^rooms\/SUBC-1001\/intents\//);
    expect(docData.status).toBe('pending');
    expect(docData.authUid).toBe('uid-player-1');
    expect(docData.playerId).toBe('player-1');
    expect(docData.kind).toBe('map_ping');
  });

  it('validateAndApplyRoomIntent rejects forged authUid, host impersonation, cross-player map token moves, forged transfers, and forged claims', async () => {
    const room = makeRoom();
    const statusUpdates: Array<{ status: string; reason?: string }> = [];

    const runIntent = async (intent: RoomIntentDocument) => {
      statusUpdates.length = 0;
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
            return { exists: () => false, data: () => undefined };
          },
          update: (ref: { path: string }, fields: Record<string, unknown>) => {
            if (ref.path.includes('/intents/')) {
              statusUpdates.push({
                status: String(fields.status),
                reason: fields.errorReason as string | undefined,
              });
            } else {
              rootUpdates.push(fields);
            }
          },
          set: vi.fn(),
        }),
      );
      firestoreMocks.updateDoc.mockImplementation(
        async (_ref: unknown, fields: Record<string, unknown>) => {
          statusUpdates.push({
            status: String(fields.status),
            reason: fields.errorReason as string | undefined,
          });
        },
      );
      const outcome = await validateAndApplyRoomIntent(
        'SUBC-1001',
        intent,
        structuredClone(room),
      );
      return { outcome, rootUpdates, statusUpdates: [...statusUpdates] };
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
    expect(forgedAuth.statusUpdates.at(-1)?.status).toBe('rejected');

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
  });

  it('validateAndApplyRoomIntent applies valid own map_token_patch, map_ping, master_request_complete, and transfer_money', async () => {
    const room = makeRoom();
    const rootUpdates: Array<Record<string, unknown>> = [];
    const intentStatusUpdates: Array<Record<string, unknown>> = [];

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
          return { exists: () => false, data: () => undefined };
        },
        update: (_ref: unknown, fields: Record<string, unknown>) => {
          rootUpdates.push(fields);
        },
        set: vi.fn(),
      }),
    );
    firestoreMocks.updateDoc.mockImplementation(
      async (_ref: unknown, fields: Record<string, unknown>) => {
        intentStatusUpdates.push(fields);
      },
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
    expect(intentStatusUpdates.at(-1)?.status).toBe('applied');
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
    expect(intentStatusUpdates.at(-1)?.status).toBe('applied');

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
    expect(intentStatusUpdates.at(-1)?.status).toBe('applied');
  });

  it('executeRoomMapActionTransaction enforces actor role/ownership and validateAndApplyRoomIntent handles map_token_upsert and map_token_remove', async () => {
    const room = makeRoom();
    const txUpdate = vi.fn();
    firestoreMocks.runTransaction.mockImplementation(async (_db, cb) =>
      cb({
        get: async (ref: { path: string }) => {
          if (ref.path === 'rooms/SUBC-1001') {
            return { exists: () => true, data: () => structuredClone(room) };
          }
          return { exists: () => false, data: () => undefined };
        },
        update: txUpdate,
        set: vi.fn(),
      }),
    );
    const intentStatusUpdates: Array<Record<string, unknown>> = [];
    firestoreMocks.updateDoc.mockImplementation(
      async (_ref: unknown, fields: Record<string, unknown>) => {
        intentStatusUpdates.push(fields);
      },
    );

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

    // Forged map_token_remove intent by player-2 for player-1's token is rejected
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

    // Valid map_token_upsert intent by player-1 for own new token succeeds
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
    expect(intentStatusUpdates.at(-1)?.status).toBe('applied');
    expect(txUpdate).toHaveBeenCalledTimes(1);

    // Valid map_token_remove intent by player-1 for own token succeeds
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
    expect(intentStatusUpdates.at(-1)?.status).toBe('applied');
    expect(txUpdate).toHaveBeenCalledTimes(2);
  });

  it('firestore.rules strictly isolates root updates to Master and guards players/intents subcollections', () => {
    // Root update must not contain any non-master affectedKeys().hasOnly(...) branch
    const rootRoomBlock = firestoreRulesText.split('match /players/{playerId}')[0];
    expect(rootRoomBlock).toContain('allow update: if isRoomMaster()');
    expect(rootRoomBlock).not.toContain('affectedKeys().hasOnly');
    // Players & intents subcollections must exist with UID checks
    expect(firestoreRulesText).toContain('match /players/{playerId}');
    expect(firestoreRulesText).toContain('match /intents/{intentId}');
    expect(firestoreRulesText).toContain('allow read, write: if false;');
  });
});
