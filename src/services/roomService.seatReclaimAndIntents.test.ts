import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoomDocument, RoomPlayerEntry } from './roomHelpers/shared';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  setDoc: vi.fn(),
  deleteDoc: vi.fn(),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  onSnapshot: vi.fn(),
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
}));

const authMocks = vi.hoisted(() => ({
  authInstance: {
    currentUser: { uid: 'uid-master' } as { uid: string } | null,
  },
  ensureAuthenticated: vi.fn(
    async () => authMocks.authInstance.currentUser?.uid ?? null,
  ),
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
}));

vi.mock('./firebase', () => ({
  getFirebaseDb: vi.fn(() => ({ __mockDb: true })),
  getFirebaseAuth: vi.fn(() => authMocks.authInstance),
  getCurrentAuthUid: vi.fn(
    () => authMocks.authInstance.currentUser?.uid ?? null,
  ),
  ensureFirebaseAuth: authMocks.ensureAuthenticated,
  getRoomDocRef: vi.fn((code: string) => ({
    type: 'document',
    path: `rooms/${code}`,
  })),
  isFirebaseConfigured: vi.fn(() => true),
}));

import {
  bindRoomPlayerSeatTransaction,
  buildFreshRoomDocument,
  deleteRoomIntentDoc,
  fetchPendingRoomIntents,
  subscribeToRoomIntents,
  validateAndApplyRoomIntent,
  type RoomIntentDocument,
} from './roomService';

function applyDottedUpdates(
  target: Record<string, unknown>,
  fields: Record<string, unknown>,
): Record<string, unknown> {
  const next = structuredClone(target);
  for (const [key, value] of Object.entries(fields)) {
    const parts = key.split('.');
    let cursor: Record<string, unknown> = next;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const segment = parts[i];
      if (
        !cursor[segment] ||
        typeof cursor[segment] !== 'object' ||
        Array.isArray(cursor[segment])
      ) {
        cursor[segment] = {};
      }
      cursor = cursor[segment] as Record<string, unknown>;
    }
    cursor[parts[parts.length - 1]] = structuredClone(value);
  }
  return next;
}

function makePlayerEntry(
  overrides: Partial<RoomPlayerEntry> & { playerId: string; trainerName: string },
): RoomPlayerEntry {
  return {
    playerId: overrides.playerId,
    role: overrides.role ?? 'player',
    trainerName: overrides.trainerName,
    trainerRank: overrides.trainerRank ?? 'starter',
    team: overrides.team ?? [],
    pcBox: overrides.pcBox ?? [],
    eggs: overrides.eggs ?? [],
    inventory: overrides.inventory ?? {},
    money: overrides.money ?? 1500,
    megaCharges: overrides.megaCharges ?? 10,
    pokedex: overrides.pokedex ?? { seenSpeciesIds: [], caughtSpeciesIds: [] },
    ribbons: overrides.ribbons ?? [],
    badges: overrides.badges ?? 0,
    badgeList: overrides.badgeList ?? [],
    joinedAt: overrides.joinedAt ?? 1_000,
    lastPatchId: overrides.lastPatchId ?? 'patch-player-init',
    ...(overrides.authUid !== undefined ? { authUid: overrides.authUid } : {}),
    updatedAt: overrides.updatedAt ?? 1_000,
  };
}

function makeRoom(options?: {
  roomCode?: string;
  masterUid?: string | null;
  hostAuthUid?: string | null;
  players?: Record<string, RoomPlayerEntry>;
}): RoomDocument {
  const roomCode = options?.roomCode ?? 'SEAT-1001';
  const effectiveMasterUid =
    options?.masterUid === undefined ? 'uid-master' : options.masterUid;
  const doc = buildFreshRoomDocument({
    roomCode,
    hostId: 'host-1',
    ...(effectiveMasterUid ? { masterUid: effectiveMasterUid } : {}),
    trainerName: 'Master Oak',
    trainerRank: 'starter',
    defenseMode: 'videogame',
    patchId: 'patch-init',
    now: 1_000,
  });
  if (options?.masterUid === null) {
    delete doc.masterUid;
  }
  if (options?.hostAuthUid === null && doc.players['host-1']) {
    delete doc.players['host-1'].authUid;
  } else if (
    typeof options?.hostAuthUid === 'string' &&
    doc.players['host-1']
  ) {
    doc.players['host-1'].authUid = options.hostAuthUid;
  }
  if (options?.players) {
    for (const [pid, entry] of Object.entries(options.players)) {
      doc.players[pid] = entry;
    }
  }
  return doc;
}

function createInMemoryFirestore(
  initialDocs: Record<string, Record<string, unknown>>,
) {
  const store = new Map<string, Record<string, unknown>>();
  for (const [path, data] of Object.entries(initialDocs)) {
    store.set(path, structuredClone(data));
  }

  const writes: Array<{ kind: 'update' | 'set' | 'delete'; path: string }> = [];
  const deleteDocPaths: string[] = [];

  firestoreMocks.deleteDoc.mockImplementation(async (ref: { path: string }) => {
    deleteDocPaths.push(ref.path);
    store.delete(ref.path);
  });

  firestoreMocks.getDocs.mockImplementation(async (target: { path?: string; target?: { path?: string } }) => {
    const colPath = target?.path ?? target?.target?.path ?? '';
    const prefix = colPath ? `${colPath}/` : '';
    const docs: Array<{ id: string; data: () => Record<string, unknown> }> = [];
    if (prefix) {
      for (const [path, data] of store.entries()) {
        if (path.startsWith(prefix)) {
          const rest = path.slice(prefix.length);
          if (!rest.includes('/')) {
            docs.push({ id: rest, data: () => structuredClone(data) });
          }
        }
      }
    }
    return { docs };
  });

  firestoreMocks.runTransaction.mockImplementation(
    async (
      _db: unknown,
      callback: (tx: {
        get: (ref: { path: string }) => Promise<{
          exists: () => boolean;
          data: () => Record<string, unknown> | undefined;
        }>;
        update: (ref: { path: string }, fields: Record<string, unknown>) => void;
        set: (ref: { path: string }, data: Record<string, unknown>) => void;
        delete: (ref: { path: string }) => void;
      }) => Promise<unknown>,
    ) => {
      const tx = {
        get: async (ref: { path: string }) => {
          const data = store.get(ref.path);
          return {
            exists: () => data !== undefined,
            data: () => (data ? structuredClone(data) : undefined),
          };
        },
        update: (ref: { path: string }, fields: Record<string, unknown>) => {
          writes.push({ kind: 'update', path: ref.path });
          const current = store.get(ref.path) ?? {};
          store.set(ref.path, applyDottedUpdates(current, fields));
        },
        set: (ref: { path: string }, data: Record<string, unknown>) => {
          writes.push({ kind: 'set', path: ref.path });
          store.set(ref.path, structuredClone(data));
        },
        delete: (ref: { path: string }) => {
          writes.push({ kind: 'delete', path: ref.path });
          store.delete(ref.path);
        },
      };
      return callback(tx);
    },
  );

  return { store, writes, deleteDocPaths };
}

beforeEach(() => {
  vi.clearAllMocks();
  authMocks.authInstance.currentUser = { uid: 'uid-master' };
  authMocks.ensureAuthenticated.mockImplementation(
    async () => authMocks.authInstance.currentUser?.uid ?? null,
  );
});

describe('bindRoomPlayerSeatTransaction', () => {
  it('binds an unbound player seat and writes root + subcollection when Master is authorized', async () => {
    const room = makeRoom({
      players: {
        'player-1': makePlayerEntry({
          playerId: 'player-1',
          trainerName: 'Ash',
        }),
      },
    });
    const fs = createInMemoryFirestore({
      'rooms/SEAT-1001': room as unknown as Record<string, unknown>,
    });

    const res = await bindRoomPlayerSeatTransaction(
      'SEAT-1001',
      ' player-1 ',
      'uid-player-1',
      { expectedTrainerName: '  ash  ' },
    );

    expect(res).toEqual({ ok: true });
    expect(fs.writes).toEqual([
      { kind: 'update', path: 'rooms/SEAT-1001' },
      { kind: 'set', path: 'rooms/SEAT-1001/players/player-1' },
    ]);
    const updatedPlayer = fs.store.get('rooms/SEAT-1001/players/player-1');
    expect(updatedPlayer?.authUid).toBe('uid-player-1');
    expect(updatedPlayer?.playerId).toBe('player-1');
  });

  it('updates existing subcollection player doc without overwriting unrelated fields', async () => {
    const playerEntry = makePlayerEntry({
      playerId: 'player-1',
      trainerName: 'Misty',
    });
    const room = makeRoom({
      players: { 'player-1': playerEntry },
    });
    const fs = createInMemoryFirestore({
      'rooms/SEAT-1001': room as unknown as Record<string, unknown>,
      'rooms/SEAT-1001/players/player-1': playerEntry as unknown as Record<string, unknown>,
    });

    const res = await bindRoomPlayerSeatTransaction(
      'SEAT-1001',
      'player-1',
      'uid-misty',
    );

    expect(res).toEqual({ ok: true });
    expect(fs.writes).toEqual([
      { kind: 'update', path: 'rooms/SEAT-1001' },
      { kind: 'update', path: 'rooms/SEAT-1001/players/player-1' },
    ]);
    expect(fs.store.get('rooms/SEAT-1001/players/player-1')?.authUid).toBe('uid-misty');
  });

  it.each([
    'constructor',
    'toString',
    '__proto__',
    'prototype',
    'player/1',
    'player.1',
    '',
    '   ',
  ])(
    'rejects unsafe or prototype-key targetPlayerId "%s" with no TypeError and zero Firestore writes',
    async (badPlayerId) => {
      const room = makeRoom({
        players: {
          'player-1': makePlayerEntry({
            playerId: 'player-1',
            trainerName: 'Ash',
          }),
        },
      });
      const fs = createInMemoryFirestore({
        'rooms/SEAT-1001': room as unknown as Record<string, unknown>,
      });

      const resWithName = await bindRoomPlayerSeatTransaction(
        'SEAT-1001',
        badPlayerId,
        'uid-attacker',
        { expectedTrainerName: 'Ash' },
      );
      expect(resWithName.ok).toBe(false);
      expect(fs.writes).toHaveLength(0);

      const resWithoutName = await bindRoomPlayerSeatTransaction(
        'SEAT-1001',
        badPlayerId,
        'uid-attacker',
      );
      expect(resWithoutName.ok).toBe(false);
      expect(fs.writes).toHaveLength(0);
      expect(fs.store.has(`rooms/SEAT-1001/players/${badPlayerId}`)).toBe(false);
    },
  );

  it('fails closed when getExpectedMasterAuthUid(roomDoc) returns null', async () => {
    const room = makeRoom({
      masterUid: null,
      hostAuthUid: null,
      players: {
        'player-1': makePlayerEntry({
          playerId: 'player-1',
          trainerName: 'Brock',
        }),
      },
    });
    const fs = createInMemoryFirestore({
      'rooms/SEAT-1001': room as unknown as Record<string, unknown>,
    });

    const res = await bindRoomPlayerSeatTransaction(
      'SEAT-1001',
      'player-1',
      'uid-player-1',
    );

    expect(res).toEqual({
      ok: false,
      reason: 'Azione consentita solo al Master della stanza.',
    });
    expect(fs.writes).toHaveLength(0);
  });

  it('rejects non-Master caller, Master self-bind, Master seat rebind, and duplicate/mismatched seats', async () => {
    const room = makeRoom({
      players: {
        'player-1': makePlayerEntry({
          playerId: 'player-1',
          trainerName: 'Ash',
        }),
        'player-2': makePlayerEntry({
          playerId: 'player-2',
          trainerName: 'Gary',
          authUid: 'uid-gary',
        }),
      },
    });
    const fs = createInMemoryFirestore({
      'rooms/SEAT-1001': room as unknown as Record<string, unknown>,
    });

    // Non-Master caller
    authMocks.authInstance.currentUser = { uid: 'uid-intruder' };
    expect(
      await bindRoomPlayerSeatTransaction('SEAT-1001', 'player-1', 'uid-new'),
    ).toEqual({
      ok: false,
      reason: 'Azione consentita solo al Master della stanza.',
    });

    // Restore Master caller
    authMocks.authInstance.currentUser = { uid: 'uid-master' };

    // Master binding own UID
    expect(
      await bindRoomPlayerSeatTransaction('SEAT-1001', 'player-1', 'uid-master'),
    ).toEqual({
      ok: false,
      reason: 'Il Master non può associare il proprio UID a un posto giocatore.',
    });

    // Rebinding Master seat
    expect(
      await bindRoomPlayerSeatTransaction('SEAT-1001', 'host-1', 'uid-new'),
    ).toEqual({
      ok: false,
      reason: 'Non puoi riassegnare il posto del Master.',
    });

    // Mismatched expectedTrainerName
    expect(
      await bindRoomPlayerSeatTransaction('SEAT-1001', 'player-1', 'uid-new', {
        expectedTrainerName: 'Misty',
      }),
    ).toEqual({
      ok: false,
      reason: 'Il nome allenatore richiesto non corrisponde al posto libero.',
    });

    // Duplicate seat for same target UID
    expect(
      await bindRoomPlayerSeatTransaction('SEAT-1001', 'player-1', 'uid-gary'),
    ).toMatchObject({ ok: false });

    // Already bound to a different UID
    expect(
      await bindRoomPlayerSeatTransaction('SEAT-1001', 'player-2', 'uid-other'),
    ).toMatchObject({ ok: false });

    expect(fs.writes).toHaveLength(0);
  });

  it('rejects missing caller auth or blank targetAuthUid before opening a transaction', async () => {
    authMocks.authInstance.currentUser = null;
    expect(
      await bindRoomPlayerSeatTransaction('SEAT-1001', 'player-1', 'uid-1'),
    ).toMatchObject({ ok: false });
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

    authMocks.authInstance.currentUser = { uid: 'uid-master' };
    expect(
      await bindRoomPlayerSeatTransaction('SEAT-1001', 'player-1', '   '),
    ).toEqual({
      ok: false,
      reason: 'UID giocatore da associare non valido.',
    });
    expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
  });
});

describe('validateAndApplyRoomIntent (reclaim_player_seat)', () => {
  it('trims padded playerId and binds the matching seat atomically', async () => {
    const room = makeRoom({
      players: {
        'player-1': makePlayerEntry({
          playerId: 'player-1',
          trainerName: 'Ash',
        }),
      },
    });
    const intent: RoomIntentDocument = {
      id: 'int-reclaim-1',
      kind: 'reclaim_player_seat',
      playerId: ' player-1 ',
      authUid: 'uid-returning-ash',
      status: 'pending',
      payload: { trainerName: ' Ash ' },
      createdAt: 100,
    };
    const fs = createInMemoryFirestore({
      'rooms/SEAT-1001': room as unknown as Record<string, unknown>,
      'rooms/SEAT-1001/intents/int-reclaim-1': intent as unknown as Record<string, unknown>,
    });

    const outcome = await validateAndApplyRoomIntent('SEAT-1001', intent, room);

    expect(outcome).toEqual({ ok: true });
    expect(fs.store.get('rooms/SEAT-1001/players/player-1')?.authUid).toBe(
      'uid-returning-ash',
    );
    expect(fs.store.has('rooms/SEAT-1001/intents/int-reclaim-1')).toBe(false);
    expect(fs.deleteDocPaths).toHaveLength(0);
  });

  it('rejects missing authUid, missing trainerName, or unsafe playerId and deletes the intent doc', async () => {
    const room = makeRoom({
      players: {
        'player-1': makePlayerEntry({
          playerId: 'player-1',
          trainerName: 'Ash',
        }),
      },
    });
    const fs = createInMemoryFirestore({
      'rooms/SEAT-1001': room as unknown as Record<string, unknown>,
      'rooms/SEAT-1001/intents/int-no-uid': { status: 'pending' },
      'rooms/SEAT-1001/intents/int-no-name': { status: 'pending' },
      'rooms/SEAT-1001/intents/int-bad-id': { status: 'pending' },
    });

    const missingUidRes = await validateAndApplyRoomIntent(
      'SEAT-1001',
      {
        id: 'int-no-uid',
        kind: 'reclaim_player_seat',
        playerId: 'player-1',
        authUid: '   ',
        status: 'pending',
        payload: { trainerName: 'Ash' },
        createdAt: 100,
      },
      room,
    );
    expect(missingUidRes).toEqual({
      ok: false,
      reason: 'UID autenticato mancante per il recupero del posto.',
    });

    const missingNameRes = await validateAndApplyRoomIntent(
      'SEAT-1001',
      {
        id: 'int-no-name',
        kind: 'reclaim_player_seat',
        playerId: 'player-1',
        authUid: 'uid-player-1',
        status: 'pending',
        payload: { trainerName: '   ' },
        createdAt: 101,
      },
      room,
    );
    expect(missingNameRes).toEqual({
      ok: false,
      reason: 'Nome allenatore mancante nella richiesta di recupero posto.',
    });

    const badIdRes = await validateAndApplyRoomIntent(
      'SEAT-1001',
      {
        id: 'int-bad-id',
        kind: 'reclaim_player_seat',
        playerId: 'constructor',
        authUid: 'uid-player-1',
        status: 'pending',
        payload: { trainerName: 'Ash' },
        createdAt: 102,
      },
      room,
    );
    expect(badIdRes.ok).toBe(false);
    expect(fs.writes).toHaveLength(0);
    expect(fs.deleteDocPaths).toEqual([
      'rooms/SEAT-1001/intents/int-no-uid',
      'rooms/SEAT-1001/intents/int-no-name',
      'rooms/SEAT-1001/intents/int-bad-id',
    ]);
  });
});

describe('fetchPendingRoomIntents & subscribeToRoomIntents', () => {
  it('queries where(status == pending) with limit(50), drops reserved/blank docs, trims identifiers, and sorts deterministically', async () => {
    const rawDocs = [
      {
        id: '.',
        data: () => ({
          status: 'pending',
          kind: 'reclaim_player_seat',
          playerId: 'player-1',
          authUid: 'uid-1',
          createdAt: 10,
        }),
      },
      {
        id: '..',
        data: () => ({
          status: 'pending',
          kind: 'reclaim_player_seat',
          playerId: 'player-1',
          authUid: 'uid-1',
          createdAt: 11,
        }),
      },
      {
        id: ' .. ',
        data: () => ({
          status: 'pending',
          kind: 'reclaim_player_seat',
          playerId: 'player-1',
          authUid: 'uid-1',
          createdAt: 12,
        }),
      },
      {
        id: 'bad/slash',
        data: () => ({
          status: 'pending',
          kind: 'reclaim_player_seat',
          playerId: 'player-1',
          authUid: 'uid-1',
          createdAt: 13,
        }),
      },
      {
        id: '   ',
        data: () => ({
          status: 'pending',
          kind: 'reclaim_player_seat',
          playerId: 'player-1',
          authUid: 'uid-1',
          createdAt: 14,
        }),
      },
      {
        id: 'blank-kind',
        data: () => ({
          status: 'pending',
          kind: '   ',
          playerId: 'player-1',
          authUid: 'uid-1',
          createdAt: 15,
        }),
      },
      {
        id: 'blank-player',
        data: () => ({
          status: 'pending',
          kind: 'reclaim_player_seat',
          playerId: '  ',
          authUid: 'uid-1',
          createdAt: 16,
        }),
      },
      {
        id: 'blank-auth',
        data: () => ({
          status: 'pending',
          kind: 'reclaim_player_seat',
          playerId: 'player-1',
          authUid: '   ',
          createdAt: 17,
        }),
      },
      {
        id: 'non-pending',
        data: () => ({
          status: 'applied',
          kind: 'reclaim_player_seat',
          playerId: 'player-1',
          authUid: 'uid-1',
          createdAt: 18,
        }),
      },
      {
        id: ' int-b ',
        data: () => ({
          status: 'pending',
          kind: ' reclaim_player_seat ',
          playerId: ' player-2 ',
          authUid: ' uid-2 ',
          payload: ['not-an-object'],
          createdAt: 200,
        }),
      },
      {
        id: 'int-a',
        data: () => ({
          status: 'pending',
          kind: 'reclaim_player_seat',
          playerId: 'player-1',
          authUid: 'uid-1',
          payload: { trainerName: 'Ash' },
          createdAt: Number.NaN,
        }),
      },
    ];

    firestoreMocks.getDocs.mockResolvedValueOnce({ docs: rawDocs });

    const fetched = await fetchPendingRoomIntents('SEAT-1001');

    expect(firestoreMocks.where).toHaveBeenCalledWith('status', '==', 'pending');
    expect(firestoreMocks.limit).toHaveBeenCalledWith(50);
    expect(fetched).toEqual([
      {
        id: 'int-a',
        kind: 'reclaim_player_seat',
        playerId: 'player-1',
        authUid: 'uid-1',
        status: 'pending',
        payload: { trainerName: 'Ash' },
        createdAt: 0,
      },
      {
        id: 'int-b',
        kind: 'reclaim_player_seat',
        playerId: 'player-2',
        authUid: 'uid-2',
        status: 'pending',
        payload: {},
        createdAt: 200,
      },
    ]);

    // Verify subscribeToRoomIntents applies the same parser and query shape
    let snapshotCallback: ((snap: { docs: typeof rawDocs }) => void) | undefined;
    firestoreMocks.onSnapshot.mockImplementationOnce(
      (_q: unknown, cb: (snap: { docs: typeof rawDocs }) => void) => {
        snapshotCallback = cb;
        return vi.fn();
      },
    );
    const received: RoomIntentDocument[][] = [];
    subscribeToRoomIntents(
      'SEAT-1001',
      (intents) => received.push(intents),
      vi.fn(),
    );
    snapshotCallback?.({ docs: rawDocs });
    expect(received).toEqual([fetched]);
  });

  it('returns [] when snap.docs is not an array and null when getDocs throws', async () => {
    firestoreMocks.getDocs.mockResolvedValueOnce({ docs: null });
    expect(await fetchPendingRoomIntents('SEAT-1001')).toEqual([]);

    firestoreMocks.getDocs.mockRejectedValueOnce(new Error('network error'));
    expect(await fetchPendingRoomIntents('SEAT-1001')).toBeNull();
  });
});

describe('deleteRoomIntentDoc', () => {
  it('deletes a valid intent doc and trims padded valid IDs', async () => {
    firestoreMocks.deleteDoc.mockResolvedValueOnce(undefined);

    await deleteRoomIntentDoc('SEAT-1001', ' int-123 ');

    expect(firestoreMocks.deleteDoc).toHaveBeenCalledTimes(1);
    expect(firestoreMocks.deleteDoc).toHaveBeenCalledWith({
      type: 'document',
      path: 'rooms/SEAT-1001/intents/int-123',
    });
  });

  it.each(['', '   ', '.', '..', ' . ', ' .. ', 'a/b', 'intents/evil'])(
    'ignores unsafe intent ID "%s" without calling deleteDoc',
    async (badId) => {
      await deleteRoomIntentDoc('SEAT-1001', badId);
      expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();
    },
  );

  it('swallows deleteDoc errors cleanly', async () => {
    firestoreMocks.deleteDoc.mockRejectedValueOnce(new Error('permission-denied'));
    await expect(
      deleteRoomIntentDoc('SEAT-1001', 'int-123'),
    ).resolves.toBeUndefined();
    expect(firestoreMocks.deleteDoc).toHaveBeenCalledTimes(1);
  });
});

describe('legacy mock-guard paths for fetchPendingRoomIntents and deleteRoomIntentDoc', () => {
  it('skips live Firestore when runTransaction is mocked but getDocs/deleteDoc are not mocked', async () => {
    vi.resetModules();

    let rawGetDocsCalled = false;
    let rawDeleteDocCalled = false;

    const unmockedGetDocs = async () => {
      rawGetDocsCalled = true;
      return { docs: [] };
    };
    const unmockedDeleteDoc = async () => {
      rawDeleteDocCalled = true;
    };

    vi.doMock('firebase/firestore', () => ({
      collection: vi.fn(),
      deleteDoc: unmockedDeleteDoc,
      doc: vi.fn(),
      getDoc: vi.fn(),
      getDocs: unmockedGetDocs,
      limit: vi.fn(),
      onSnapshot: vi.fn(),
      query: vi.fn(),
      runTransaction: vi.fn(),
      setDoc: vi.fn(),
      updateDoc: vi.fn(),
      where: vi.fn(),
    }));

    const isolatedRoomService = await import('./roomService');

    const pending = await isolatedRoomService.fetchPendingRoomIntents('SEAT-1001');
    expect(pending).toBeNull();
    expect(rawGetDocsCalled).toBe(false);

    await isolatedRoomService.deleteRoomIntentDoc('SEAT-1001', 'int-valid');
    expect(rawDeleteDocCalled).toBe(false);
  });
});
