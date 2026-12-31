import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  BattlefieldState,
  MapToken,
  PokemonInstance,
  RoomMapScene,
  RoomMapState,
} from '../types';
import type { RoomDocument } from './roomHelpers/shared';
import { createContestState } from '../engine';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  setDoc: vi.fn(),
  deleteDoc: vi.fn(),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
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
  limit: vi.fn(),
  onSnapshot: firestoreMocks.onSnapshot,
  query: vi.fn(),
  runTransaction: firestoreMocks.runTransaction,
  setDoc: firestoreMocks.setDoc,
  updateDoc: firestoreMocks.updateDoc,
  where: vi.fn(),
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
  buildFreshRoomDocument,
  executeRoomMapActionTransaction,
  mutateRoomMapStateTransaction,
  patchRoomMapTokenWithSheetTransaction,
  transferRoomMoneyTransaction,
  validateAndApplyRoomIntent,
  type RoomIntentDocument,
  type RoomTransactionIntentGuard,
} from './roomService';

interface StoredEntry {
  version: number;
  data: Record<string, unknown>;
}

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

/**
 * Minimal in-memory Firestore emulator with:
 * - Strict read-before-write transaction ordering assertion
 * - Optimistic concurrency control (OCC) version checks with automatic retries
 * - Full operation log for reads, writes, and deletes
 */
function createInMemoryFirestore(initialDocs: Record<string, Record<string, unknown>>) {
  const store = new Map<string, StoredEntry>();
  for (const [path, data] of Object.entries(initialDocs)) {
    store.set(path, { version: 1, data: structuredClone(data) });
  }

  const txReadPaths: string[] = [];
  const txWritePaths: string[] = [];
  const txDeletePaths: string[] = [];
  const deleteDocPaths: string[] = [];

  firestoreMocks.deleteDoc.mockImplementation(async (ref: { path: string }) => {
    deleteDocPaths.push(ref.path);
    store.delete(ref.path);
  });

  firestoreMocks.getDocs.mockResolvedValue({ docs: [] });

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
      const maxAttempts = 5;
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        const readVersions = new Map<string, number | null>();
        const pendingOps: Array<
          | { kind: 'update'; path: string; fields: Record<string, unknown> }
          | { kind: 'set'; path: string; data: Record<string, unknown> }
          | { kind: 'delete'; path: string }
        > = [];
        let hasWritten = false;

        const tx = {
          get: async (ref: { path: string }) => {
            if (hasWritten) {
              throw new Error(
                `Firestore transaction ordering violation: tx.get(${ref.path}) called after a write`,
              );
            }
            txReadPaths.push(ref.path);
            const entry = store.get(ref.path);
            if (!readVersions.has(ref.path)) {
              readVersions.set(ref.path, entry ? entry.version : null);
            }
            return {
              exists: () => entry !== undefined,
              data: () => (entry ? structuredClone(entry.data) : undefined),
            };
          },
          update: (ref: { path: string }, fields: Record<string, unknown>) => {
            hasWritten = true;
            pendingOps.push({
              kind: 'update',
              path: ref.path,
              fields: structuredClone(fields),
            });
          },
          set: (ref: { path: string }, data: Record<string, unknown>) => {
            hasWritten = true;
            pendingOps.push({
              kind: 'set',
              path: ref.path,
              data: structuredClone(data),
            });
          },
          delete: (ref: { path: string }) => {
            hasWritten = true;
            pendingOps.push({ kind: 'delete', path: ref.path });
          },
        };

        const result = await callback(tx);

        // Yield once so concurrent Promise.all transactions can overlap their read/write phases
        await Promise.resolve();

        // Check OCC versions for all documents read in this attempt
        let conflicted = false;
        for (const [path, expectedVersion] of readVersions.entries()) {
          const current = store.get(path);
          const currentVersion = current ? current.version : null;
          if (currentVersion !== expectedVersion) {
            conflicted = true;
            break;
          }
        }

        if (conflicted) {
          if (attempt === maxAttempts) {
            throw Object.assign(new Error('Transaction aborted due to contention'), {
              code: 'aborted',
            });
          }
          continue;
        }

        // Commit buffered writes atomically
        for (const op of pendingOps) {
          const current = store.get(op.path);
          const nextVersion = (current?.version ?? 0) + 1;
          if (op.kind === 'update') {
            if (!current) {
              throw new Error(`Cannot update missing document ${op.path}`);
            }
            store.set(op.path, {
              version: nextVersion,
              data: applyDottedUpdates(current.data, op.fields),
            });
            txWritePaths.push(op.path);
          } else if (op.kind === 'set') {
            store.set(op.path, {
              version: nextVersion,
              data: structuredClone(op.data),
            });
            txWritePaths.push(op.path);
          } else if (op.kind === 'delete') {
            store.delete(op.path);
            txDeletePaths.push(op.path);
          }
        }

        return result;
      }

      throw new Error('Unreachable');
    },
  );

  return {
    store,
    txReadPaths,
    txWritePaths,
    txDeletePaths,
    deleteDocPaths,
    getRoom: (code: string) =>
      structuredClone(store.get(`rooms/${code}`)?.data) as unknown as RoomDocument,
  };
}

function makePokemon(instanceId: string, nickname: string): PokemonInstance {
  return {
    instanceId,
    speciesId: 'pikachu',
    nickname,
    rank: 'rookie',
    nature: 'Jolly',
    abilityId: 'ball-fetch',
    currentHp: 10,
    currentWill: 4,
    statuses: [],
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 2,
      insight: 2,
    },
    socialAttributes: {
      tough: 2,
      cool: 3,
      beauty: 2,
      cute: 2,
      clever: 2,
    },
    skills: {
      brawl: 2,
      channel: 2,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 1,
      stealth: 1,
      etiquette: 1,
      intimidate: 1,
      perform: 2,
    },
    knownMoveIds: ['thunder-shock'],
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
  };
}

function makeRoom(roomCode = 'GUARD-01'): RoomDocument {
  const room = buildFreshRoomDocument({
    roomCode,
    hostId: 'master-1',
    masterUid: 'uid-master',
    trainerName: 'Master Oak',
    trainerRank: 'master',
    defenseMode: 'videogame',
    patchId: 'init-1',
    now: 1000,
  });

  room.players['plr_alice'] = {
    playerId: 'plr_alice',
    authUid: 'uid-alice',
    trainerName: 'Alice',
    trainerRank: 'rookie',
    role: 'player',
    team: [makePokemon('p1-mon-a', 'Sparky')],
    pcBox: [],
    inventory: { potion: 3 },
    money: 1500,
    joinedAt: 1001,
    updatedAt: 1001,
    lastPatchId: 'alice-init',
  };

  room.players['plr_bob'] = {
    playerId: 'plr_bob',
    authUid: 'uid-bob',
    trainerName: 'Bob',
    trainerRank: 'rookie',
    role: 'player',
    team: [makePokemon('p2-mon-a', 'Staryu')],
    pcBox: [],
    inventory: { potion: 1 },
    money: 1000,
    joinedAt: 1002,
    updatedAt: 1002,
    lastPatchId: 'bob-init',
  };

  room.arena.battleStatus = 'active';
  room.arena.attackerId = 'plr_alice:p1-mon-a';
  room.arena.defenderId = 'plr_bob:p2-mon-a';
  room.arena.battlefield = {
    terrain: 'none',
    attackerHazards: [],
    defenderHazards: [],
    attackerScreens: [],
    defenderScreens: [],
    allySideIds: ['plr_alice:p1-mon-a'],
    foeSideIds: ['plr_bob:p2-mon-a'],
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
        fogEnabled: false,
        fogCells: [],
        hotspots: [],
        tokens: [
          {
            id: 'tok-alice',
            kind: 'pokemon',
            name: 'Sparky',
            affiliation: 'ally',
            ownerPlayerId: 'plr_alice',
            x: 20,
            y: 20,
            size: 1,
            currentHp: 10,
            maxHp: 10,
            movementCells: 4,
            initiative: 5,
            statuses: [],
          } as MapToken,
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

  room.activeContest = createContestState({
    id: 'contest-1',
    title: 'Gara di Cuoripoli',
    category: 'cool',
    rank: 'rookie',
    participants: [
      {
        id: 'part-alice',
        ownerPlayerId: 'plr_alice',
        ownerName: 'Alice',
        refId: 'plr_alice:p1-mon-a',
        name: 'Sparky',
        speciesId: 'pikachu',
        socialStats: { tough: 2, cool: 3, beauty: 2, cute: 2, clever: 2 },
        performSkill: 2,
      },
    ],
  });

  return room;
}

describe('Transactional intent guard and retry settlement reset', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMocks.authInstance.currentUser = { uid: 'uid-master' };
  });

  it('applies transfer_money at most once under concurrent and sequential Master tab execution with zero extra writes or deleteDoc calls', async () => {
    const room = makeRoom('GUARD-01');
    const intent: RoomIntentDocument = {
      id: 'int-money-1',
      kind: 'transfer_money',
      playerId: 'plr_alice',
      authUid: 'uid-alice',
      status: 'pending',
      createdAt: 2000,
      payload: {
        toPlayerId: 'plr_bob',
        amount: 400,
      },
    };

    const fs = createInMemoryFirestore({
      'rooms/GUARD-01': room as unknown as Record<string, unknown>,
      'rooms/GUARD-01/intents/int-money-1': intent as unknown as Record<
        string,
        unknown
      >,
    });

    // Two Master tabs process the same pending intent concurrently
    const [res1, res2] = await Promise.all([
      validateAndApplyRoomIntent('GUARD-01', intent, structuredClone(room)),
      validateAndApplyRoomIntent('GUARD-01', intent, structuredClone(room)),
    ]);

    const outcomes = [res1, res2];
    expect(outcomes.filter((r) => r.ok)).toHaveLength(1);
    const noop = outcomes.find((r) => !r.ok);
    expect(noop).toMatchObject({
      ok: false,
      alreadySettled: true,
    });
    expect(noop?.retryable).toBeFalsy();

    // Money deducted exactly once (1500 -> 1100, NOT 700)
    const afterConcurrent = fs.getRoom('GUARD-01');
    expect(afterConcurrent.players['plr_alice'].money).toBe(1100);
    expect(afterConcurrent.players['plr_bob'].money).toBe(1400);
    expect(fs.store.has('rooms/GUARD-01/intents/int-money-1')).toBe(false);
    expect(fs.txWritePaths).toEqual(['rooms/GUARD-01']);
    expect(fs.txDeletePaths).toEqual(['rooms/GUARD-01/intents/int-money-1']);
    expect(fs.deleteDocPaths).toEqual([]);

    // Sequential third call on the now-missing intent is also a clean no-op
    const res3 = await validateAndApplyRoomIntent(
      'GUARD-01',
      intent,
      structuredClone(afterConcurrent),
    );
    expect(res3).toMatchObject({ ok: false, alreadySettled: true });
    expect(res3.retryable).toBeFalsy();
    expect(fs.getRoom('GUARD-01').players['plr_alice'].money).toBe(1100);
    expect(fs.txWritePaths).toEqual(['rooms/GUARD-01']);
    expect(fs.deleteDocPaths).toEqual([]);
  });

  it('aborts without writes or deleteDoc when the intent document exists with non-pending status', async () => {
    const room = makeRoom('GUARD-02');
    const intent: RoomIntentDocument = {
      id: 'int-already-applied',
      kind: 'transfer_money',
      playerId: 'plr_alice',
      authUid: 'uid-alice',
      status: 'pending',
      createdAt: 2000,
      payload: { toPlayerId: 'plr_bob', amount: 250 },
    };

    const fs = createInMemoryFirestore({
      'rooms/GUARD-02': room as unknown as Record<string, unknown>,
      'rooms/GUARD-02/intents/int-already-applied': {
        ...intent,
        status: 'applied',
      } as unknown as Record<string, unknown>,
    });

    const res = await validateAndApplyRoomIntent(
      'GUARD-02',
      intent,
      structuredClone(room),
    );

    expect(res).toMatchObject({ ok: false, alreadySettled: true });
    expect(res.retryable).toBeFalsy();
    expect(fs.getRoom('GUARD-02').players['plr_alice'].money).toBe(1500);
    expect(fs.txWritePaths).toEqual([]);
    expect(fs.txDeletePaths).toEqual([]);
    expect(fs.deleteDocPaths).toEqual([]);
  });

  it('resets per-attempt settlement state on Firestore retry so a retry returning { ok: false } still deletes the rejected pending intent', async () => {
    const roomAttempt1 = makeRoom('GUARD-03');
    roomAttempt1.players['plr_alice'].money = 1500;
    const roomAttempt2 = makeRoom('GUARD-03');
    roomAttempt2.players['plr_alice'].money = 100; // Spent concurrently before retry

    const intent: RoomIntentDocument = {
      id: 'int-retry-reject',
      kind: 'transfer_money',
      playerId: 'plr_alice',
      authUid: 'uid-alice',
      status: 'pending',
      createdAt: 2000,
      payload: { toPlayerId: 'plr_bob', amount: 400 },
    };

    const intentExists = { value: true };
    const deletedViaDeleteDoc: string[] = [];
    let attemptCount = 0;
    let attempt1CalledTxDelete = false;
    let attempt2CalledTxDelete = false;

    firestoreMocks.deleteDoc.mockImplementation(async (ref: { path: string }) => {
      deletedViaDeleteDoc.push(ref.path);
      if (ref.path === 'rooms/GUARD-03/intents/int-retry-reject') {
        intentExists.value = false;
      }
    });

    firestoreMocks.runTransaction.mockImplementationOnce(
      async (
        _db: unknown,
        cb: (tx: {
          get: (ref: { path: string }) => Promise<{
            exists: () => boolean;
            data: () => Record<string, unknown> | undefined;
          }>;
          update: (ref: { path: string }, fields: Record<string, unknown>) => void;
          delete: (ref: { path: string }) => void;
        }) => Promise<unknown>,
      ) => {
        // Attempt 1: succeeds inside callback (invokes onCommit -> tx.delete), then conflicts before commit
        attemptCount += 1;
        await cb({
          get: async (ref) => {
            if (ref.path === 'rooms/GUARD-03/intents/int-retry-reject') {
              return {
                exists: () => intentExists.value,
                data: () =>
                  intentExists.value
                    ? (structuredClone(intent) as unknown as Record<string, unknown>)
                    : undefined,
              };
            }
            if (ref.path === 'rooms/GUARD-03') {
              return {
                exists: () => true,
                data: () =>
                  structuredClone(roomAttempt1) as unknown as Record<string, unknown>,
              };
            }
            return { exists: () => false, data: () => undefined };
          },
          update: vi.fn(),
          delete: () => {
            attempt1CalledTxDelete = true;
          },
        });

        // Simulated Firestore conflict: Attempt 1 rolled back, Attempt 2 runs against updated roomAttempt2 (money = 100)
        attemptCount += 1;
        return cb({
          get: async (ref) => {
            if (ref.path === 'rooms/GUARD-03/intents/int-retry-reject') {
              return {
                exists: () => intentExists.value,
                data: () =>
                  intentExists.value
                    ? (structuredClone(intent) as unknown as Record<string, unknown>)
                    : undefined,
              };
            }
            if (ref.path === 'rooms/GUARD-03') {
              return {
                exists: () => true,
                data: () =>
                  structuredClone(roomAttempt2) as unknown as Record<string, unknown>,
              };
            }
            return { exists: () => false, data: () => undefined };
          },
          update: vi.fn(),
          delete: () => {
            attempt2CalledTxDelete = true;
          },
        });
      },
    );

    const res = await validateAndApplyRoomIntent(
      'GUARD-03',
      intent,
      structuredClone(roomAttempt1),
    );

    expect(attemptCount).toBe(2);
    expect(attempt1CalledTxDelete).toBe(true);
    expect(attempt2CalledTxDelete).toBe(false);
    expect(res.ok).toBe(false);
    expect(res.alreadySettled).toBeFalsy();
    expect(res.retryable).toBeFalsy();
    // Critical assertion: rejected intent MUST be deleted via deleteDoc, not left stuck in pending
    expect(deletedViaDeleteDoc).toEqual([
      'rooms/GUARD-03/intents/int-retry-reject',
    ]);
    expect(intentExists.value).toBe(false);
  });

  it('reads intentRef before writes and aborts cleanly when already settled across map transactions and all refactored direct helpers', async () => {
    const cases: Array<{
      name: string;
      makeIntent: (id: string) => RoomIntentDocument;
      mutateRoom?: (room: RoomDocument) => void;
    }> = [
      {
        name: 'map_token_patch (mutateRoomMapStateTransaction)',
        makeIntent: (id) => ({
          id,
          kind: 'map_token_patch',
          playerId: 'plr_alice',
          authUid: 'uid-alice',
          status: 'pending',
          createdAt: 2001,
          payload: { mapId: 'map-1', tokenId: 'tok-alice', tokenPatch: { x: 45, y: 55 } },
        }),
      },
      {
        name: 'map_token_upsert (executeRoomMapActionTransaction)',
        makeIntent: (id) => ({
          id,
          kind: 'map_token_upsert',
          playerId: 'plr_alice',
          authUid: 'uid-alice',
          status: 'pending',
          createdAt: 2002,
          payload: {
            mapId: 'map-1',
            token: {
              id: 'tok-alice-2',
              kind: 'pokemon',
              name: 'Pichu',
              affiliation: 'ally',
              ownerPlayerId: 'plr_alice',
              x: 30,
              y: 30,
              size: 1,
              currentHp: 6,
              maxHp: 6,
              movementCells: 4,
              initiative: 4,
              statuses: [],
            },
          },
        }),
      },
      {
        name: 'map_token_remove (executeRoomMapActionTransaction)',
        makeIntent: (id) => ({
          id,
          kind: 'map_token_remove',
          playerId: 'plr_alice',
          authUid: 'uid-alice',
          status: 'pending',
          createdAt: 2003,
          payload: { mapId: 'map-1', tokenId: 'tok-alice' },
        }),
      },
      {
        name: 'map_ping (mutateRoomMapStateTransaction publicOnly)',
        makeIntent: (id) => ({
          id,
          kind: 'map_ping',
          playerId: 'plr_alice',
          authUid: 'uid-alice',
          status: 'pending',
          createdAt: 2004,
          payload: {
            ping: {
              id: 'ping-1',
              mapId: 'map-1',
              x: 50,
              y: 50,
              senderName: 'Alice',
              color: '#D99B26',
              createdAt: 2004,
            },
          },
        }),
      },
      {
        name: 'arena_apply_move_stat_change (applyRoomMoveStatChangeTransaction)',
        makeIntent: (id) => ({
          id,
          kind: 'arena_apply_move_stat_change',
          playerId: 'plr_alice',
          authUid: 'uid-alice',
          status: 'pending',
          createdAt: 2005,
          payload: { side: 'defender', key: 'defense', delta: -1 },
        }),
      },
      {
        name: 'arena_adjust_combatant_actions (adjustRoomCombatantActionCountTransaction)',
        makeIntent: (id) => ({
          id,
          kind: 'arena_adjust_combatant_actions',
          playerId: 'plr_alice',
          authUid: 'uid-alice',
          status: 'pending',
          createdAt: 2006,
          payload: { refId: 'plr_alice:p1-mon-a', options: { count: 1 } },
        }),
      },
      {
        name: 'arena_record_ball_fetch (recordRoomBallFetchTransaction)',
        makeIntent: (id) => ({
          id,
          kind: 'arena_record_ball_fetch',
          playerId: 'plr_alice',
          authUid: 'uid-alice',
          status: 'pending',
          createdAt: 2007,
          payload: { refId: 'plr_alice:p1-mon-a' },
        }),
      },
      {
        name: 'extended_check_contribution (submitRoomExtendedCheckContributionTransaction)',
        makeIntent: (id) => ({
          id,
          kind: 'extended_check_contribution',
          playerId: 'plr_alice',
          authUid: 'uid-alice',
          status: 'pending',
          createdAt: 2008,
          payload: {
            contribution: {
              playerId: 'plr_alice',
              playerName: 'Alice',
              actorName: 'Alice',
              diceRolled: 3,
              successes: 2,
            },
          },
        }),
      },
      {
        name: 'contest_intro (rollRoomContestIntroTransaction)',
        makeIntent: (id) => ({
          id,
          kind: 'contest_intro',
          playerId: 'plr_alice',
          authUid: 'uid-alice',
          status: 'pending',
          createdAt: 2009,
          payload: { participantId: 'part-alice', bonusDice: 1 },
        }),
      },
      {
        name: 'contest_appeal (rollRoomContestAppealTransaction)',
        makeIntent: (id) => ({
          id,
          kind: 'contest_appeal',
          playerId: 'plr_alice',
          authUid: 'uid-alice',
          status: 'pending',
          createdAt: 2010,
          payload: {
            input: {
              participantId: 'part-alice',
              move: {
                id: 'thunder-shock',
                name: 'Thunder Shock',
                nameIt: 'Tuonoshock',
                type: 'Electric',
                category: 'Special',
              },
              bonusDice: 1,
            },
          },
        }),
        mutateRoom: (room) => {
          if (room.activeContest) {
            room.activeContest.phase = 'appeal';
          }
        },
      },
      {
        name: 'arena_update_battlefield (updateRoomBattlefieldTransaction)',
        makeIntent: (id) => ({
          id,
          kind: 'arena_update_battlefield',
          playerId: 'plr_alice',
          authUid: 'uid-alice',
          status: 'pending',
          createdAt: 2011,
          payload: {
            patch: { allySideIds: ['plr_alice:p1-mon-a'] },
          },
        }),
      },
    ];

    for (const tc of cases) {
      const roomCode = 'GUARD-ALL';
      const room = makeRoom(roomCode);
      tc.mutateRoom?.(room);
      const intentId = `int-${tc.name.split(' ')[0]}`;
      const intent = tc.makeIntent(intentId);
      const intentPath = `rooms/${roomCode}/intents/${intentId}`;

      const fs = createInMemoryFirestore({
        [`rooms/${roomCode}`]: room as unknown as Record<string, unknown>,
        [intentPath]: intent as unknown as Record<string, unknown>,
      });

      // 1st call succeeds, reads intentRef before any write, and deletes intent atomically
      const first = await validateAndApplyRoomIntent(
        roomCode,
        intent,
        structuredClone(room),
      );
      expect(first.ok, `${tc.name} first apply should succeed`).toBe(true);
      expect(
        fs.txReadPaths[0],
        `${tc.name} must read intentRef before any write`,
      ).toBe(intentPath);
      expect(fs.txDeletePaths).toContain(intentPath);
      expect(fs.deleteDocPaths).toEqual([]);

      const writesAfterFirst = fs.txWritePaths.length;

      // 2nd call (e.g. second Master tab with stale room snapshot) on already-settled intent aborts with zero writes and zero deleteDoc calls
      const second = await validateAndApplyRoomIntent(
        roomCode,
        intent,
        structuredClone(room),
      );
      expect(second, `${tc.name} second apply should be a no-op`).toMatchObject({
        ok: false,
        alreadySettled: true,
      });
      expect(fs.txWritePaths.length).toBe(writesAfterFirst);
      expect(fs.deleteDocPaths).toEqual([]);
    }
  });

  it('enforces intentGuard inside patchRoomMapTokenWithSheetTransaction before writing', async () => {
    const roomCode = 'GUARD-SHEET';
    const room = makeRoom(roomCode);
    const intentPath = `rooms/${roomCode}/intents/int-sheet-1`;

    const fs = createInMemoryFirestore({
      [`rooms/${roomCode}`]: room as unknown as Record<string, unknown>,
    });

    let alreadySettledCalled = false;
    const intentGuard: RoomTransactionIntentGuard = {
      intentRef: { type: 'document', path: intentPath } as unknown as RoomTransactionIntentGuard['intentRef'],
      onAlreadySettled: () => {
        alreadySettledCalled = true;
      },
    };

    const res = await patchRoomMapTokenWithSheetTransaction(
      roomCode,
      'map-1',
      'tok-alice',
      { x: 80, y: 80 },
      {
        kind: 'pokemon',
        refId: 'plr_alice:p1-mon-a',
        patch: { currentHp: 8 },
      },
      { role: 'master' },
      { intentGuard },
    );

    expect(res).toEqual({
      ok: false,
      mapState: null,
      reason: 'Intento già elaborato.',
    });
    expect(alreadySettledCalled).toBe(true);
    expect(fs.txReadPaths[0]).toBe(intentPath);
    expect(fs.txReadPaths).toContain(`rooms/${roomCode}`);
    expect(fs.txWritePaths).toEqual([]);
  });

  it('preserves non-intent callers of runRoomTransaction, mutateRoomMapStateTransaction, and executeRoomMapActionTransaction with zero intent reads', async () => {
    const roomCode = 'GUARD-DIRECT';
    const room = makeRoom(roomCode);
    const fs = createInMemoryFirestore({
      [`rooms/${roomCode}`]: room as unknown as Record<string, unknown>,
    });

    const moneyRes = await transferRoomMoneyTransaction(
      roomCode,
      'plr_alice',
      'plr_bob',
      100,
    );
    expect(moneyRes.ok).toBe(true);
    expect(fs.getRoom(roomCode).players['plr_alice'].money).toBe(1400);

    const mapRes = await mutateRoomMapStateTransaction(roomCode, (prev) => ({
      ...prev,
      round: prev.round + 1,
    }));
    expect(mapRes?.round).toBe(2);

    const actionRes = await executeRoomMapActionTransaction(
      roomCode,
      { kind: 'move_token', mapId: 'map-1', tokenId: 'tok-alice', x: 60, y: 60 },
      { role: 'master' },
    );
    expect(actionRes).not.toBeNull();
    expect(
      fs.txReadPaths.some((p) => p.includes('/intents/')),
    ).toBe(false);
  });

  it('commits back-to-back dependent map_token_upsert -> map_token_patch intents against a stale cached roomDoc', async () => {
    const roomCode = 'GUARD-CHAIN-MAP';
    const staleRoom = makeRoom(roomCode);
    const upsertIntent: RoomIntentDocument = {
      id: 'int-chain-upsert',
      kind: 'map_token_upsert',
      playerId: 'plr_alice',
      authUid: 'uid-alice',
      status: 'pending',
      createdAt: 3001,
      payload: {
        mapId: 'map-1',
        token: {
          id: 'tok-alice-new',
          kind: 'pokemon',
          name: 'Pichu',
          affiliation: 'ally',
          ownerPlayerId: 'plr_alice',
          x: 30,
          y: 30,
          size: 1,
          currentHp: 6,
          maxHp: 6,
          movementCells: 4,
          initiative: 4,
          statuses: [],
        },
      },
    };
    const patchIntent: RoomIntentDocument = {
      id: 'int-chain-patch',
      kind: 'map_token_patch',
      playerId: 'plr_alice',
      authUid: 'uid-alice',
      status: 'pending',
      createdAt: 3002,
      payload: {
        mapId: 'map-1',
        tokenId: 'tok-alice-new',
        tokenPatch: { x: 65, y: 70 },
      },
    };

    const fs = createInMemoryFirestore({
      [`rooms/${roomCode}`]: staleRoom as unknown as Record<string, unknown>,
      [`rooms/${roomCode}/intents/${upsertIntent.id}`]: upsertIntent as unknown as Record<
        string,
        unknown
      >,
      [`rooms/${roomCode}/intents/${patchIntent.id}`]: patchIntent as unknown as Record<
        string,
        unknown
      >,
    });

    // Both intents receive the same staleRoom snapshot (no onSnapshot wait between drains)
    const first = await validateAndApplyRoomIntent(
      roomCode,
      upsertIntent,
      structuredClone(staleRoom),
    );
    const second = await validateAndApplyRoomIntent(
      roomCode,
      patchIntent,
      structuredClone(staleRoom),
    );

    expect(first).toEqual({ ok: true });
    expect(second).toEqual({ ok: true });
    expect(fs.deleteDocPaths).toEqual([]);
    expect(fs.txDeletePaths).toEqual([
      `rooms/${roomCode}/intents/${upsertIntent.id}`,
      `rooms/${roomCode}/intents/${patchIntent.id}`,
    ]);
    const finalScene = fs.getRoom(roomCode).mapState?.maps.find((m) => m.id === 'map-1');
    const movedToken = finalScene?.tokens.find((t) => t.id === 'tok-alice-new');
    expect(movedToken).toBeDefined();
    expect(movedToken?.x).toBe(65);
    expect(movedToken?.y).toBe(70);
  });

  it('commits back-to-back swap_team_with_pc_box -> evolve_pokemon against a stale cached roomDoc using hydrated player subcollection state', async () => {
    const roomCode = 'GUARD-CHAIN-EVO';
    const staleRoom = makeRoom(roomCode);
    const pichuMon: PokemonInstance = {
      ...makePokemon('p1-box-pichu', 'Pichu'),
      speciesId: 'pichu',
      rank: 'starter',
      trainingPoints: 5,
    };
    staleRoom.players['plr_alice'].pcBox = [pichuMon];

    const swapIntent: RoomIntentDocument = {
      id: 'int-chain-swap',
      kind: 'swap_team_with_pc_box',
      playerId: 'plr_alice',
      authUid: 'uid-alice',
      status: 'pending',
      createdAt: 3101,
      payload: {
        teamInstanceId: 'p1-mon-a',
        pcBoxInstanceId: 'p1-box-pichu',
      },
    };
    const evolveIntent: RoomIntentDocument = {
      id: 'int-chain-evo',
      kind: 'evolve_pokemon',
      playerId: 'plr_alice',
      authUid: 'uid-alice',
      status: 'pending',
      createdAt: 3102,
      payload: {
        pokemonId: 'p1-box-pichu',
        newSpeciesId: 'pikachu',
        tpCost: 0,
      },
    };

    const speciesMap = {
      pichu: {
        id: 'pichu',
        name: 'Pichu',
        dexNumber: 172,
        types: ['Electric'],
        baseHp: 3,
        attributes: {
          strength: { min: 1, max: 3 },
          dexterity: { min: 1, max: 4 },
          vitality: { min: 1, max: 3 },
          special: { min: 1, max: 3 },
          insight: { min: 1, max: 3 },
        },
        abilities: ['Static'],
        recommendedRank: 'starter',
        evolutions: [{ to: 'pikachu', kind: 'happiness' }],
      },
      pikachu: {
        id: 'pikachu',
        name: 'Pikachu',
        dexNumber: 25,
        types: ['Electric'],
        baseHp: 4,
        attributes: {
          strength: { min: 2, max: 4 },
          dexterity: { min: 2, max: 5 },
          vitality: { min: 2, max: 4 },
          special: { min: 2, max: 4 },
          insight: { min: 2, max: 4 },
        },
        abilities: ['Static'],
        recommendedRank: 'rookie',
        evolutions: [],
      },
    } as unknown as NonNullable<Parameters<typeof validateAndApplyRoomIntent>[3]>['speciesMap'];

    const fs = createInMemoryFirestore({
      [`rooms/${roomCode}`]: staleRoom as unknown as Record<string, unknown>,
      [`rooms/${roomCode}/players/plr_alice`]: staleRoom.players[
        'plr_alice'
      ] as unknown as Record<string, unknown>,
      [`rooms/${roomCode}/intents/${swapIntent.id}`]: swapIntent as unknown as Record<
        string,
        unknown
      >,
      [`rooms/${roomCode}/intents/${evolveIntent.id}`]: evolveIntent as unknown as Record<
        string,
        unknown
      >,
    });

    const swapRes = await validateAndApplyRoomIntent(
      roomCode,
      swapIntent,
      structuredClone(staleRoom),
    );
    const evoRes = await validateAndApplyRoomIntent(
      roomCode,
      evolveIntent,
      structuredClone(staleRoom),
      { speciesMap },
    );

    expect(swapRes).toEqual({ ok: true });
    expect(evoRes).toEqual({ ok: true });
    expect(fs.deleteDocPaths).toEqual([]);
    const aliceSubDoc = fs.store.get(`rooms/${roomCode}/players/plr_alice`)
      ?.data as unknown as RoomDocument['players'][string];
    expect(aliceSubDoc.team.find((p) => p.instanceId === 'p1-box-pichu')?.speciesId).toBe(
      'pikachu',
    );
  });

  it('prevents stale arena_set_attacker and arena_set_defender intents from resurrecting an ended battle or overwriting Master combatant changes', async () => {
    const roomCode = 'GUARD-STALE-BATTLE';
    const staleRoom = makeRoom(roomCode);
    staleRoom.players['plr_alice'].team.push(makePokemon('p1-mon-b', 'Raichu'));
    staleRoom.players['plr_bob'].team.push(makePokemon('p2-mon-b', 'Starmie'));

    // Live Firestore room has been ended by the Master
    const endedLiveRoom = structuredClone(staleRoom);
    endedLiveRoom.arena.battleStatus = 'idle';
    endedLiveRoom.arena.attackerId = null;
    endedLiveRoom.arena.defenderId = null;

    const staleAttackerIntent: RoomIntentDocument = {
      id: 'int-stale-atk',
      kind: 'arena_set_attacker',
      playerId: 'plr_alice',
      authUid: 'uid-alice',
      status: 'pending',
      createdAt: 3201,
      payload: { refId: 'plr_alice:p1-mon-b' },
    };
    const staleDefenderIntent: RoomIntentDocument = {
      id: 'int-stale-def',
      kind: 'arena_set_defender',
      playerId: 'plr_bob',
      authUid: 'uid-bob',
      status: 'pending',
      createdAt: 3202,
      payload: { refId: 'plr_bob:p2-mon-b' },
    };

    const fsEnded = createInMemoryFirestore({
      [`rooms/${roomCode}`]: endedLiveRoom as unknown as Record<string, unknown>,
      [`rooms/${roomCode}/intents/${staleAttackerIntent.id}`]:
        staleAttackerIntent as unknown as Record<string, unknown>,
      [`rooms/${roomCode}/intents/${staleDefenderIntent.id}`]:
        staleDefenderIntent as unknown as Record<string, unknown>,
    });

    const atkRes = await validateAndApplyRoomIntent(
      roomCode,
      staleAttackerIntent,
      structuredClone(staleRoom),
    );
    const defRes = await validateAndApplyRoomIntent(
      roomCode,
      staleDefenderIntent,
      structuredClone(staleRoom),
    );

    expect(atkRes.ok).toBe(false);
    expect(defRes.ok).toBe(false);
    expect(fsEnded.txWritePaths).toEqual([]);
    expect(fsEnded.getRoom(roomCode).arena.battleStatus).toBe('idle');
    expect(fsEnded.getRoom(roomCode).arena.attackerId).toBeNull();
    expect(fsEnded.getRoom(roomCode).arena.defenderId).toBeNull();
    expect(fsEnded.deleteDocPaths).toEqual([
      `rooms/${roomCode}/intents/${staleAttackerIntent.id}`,
      `rooms/${roomCode}/intents/${staleDefenderIntent.id}`,
    ]);

    // Master replaced the attacker slot with Bob's Pokemon while battle remains active
    const swappedLiveRoom = structuredClone(staleRoom);
    swappedLiveRoom.arena.attackerId = 'plr_bob:p2-mon-a';
    const staleOverwriteIntent: RoomIntentDocument = {
      id: 'int-stale-overwrite',
      kind: 'arena_set_attacker',
      playerId: 'plr_alice',
      authUid: 'uid-alice',
      status: 'pending',
      createdAt: 3203,
      payload: { refId: 'plr_alice:p1-mon-b' },
    };

    const fsSwapped = createInMemoryFirestore({
      [`rooms/${roomCode}`]: swappedLiveRoom as unknown as Record<string, unknown>,
      [`rooms/${roomCode}/intents/${staleOverwriteIntent.id}`]:
        staleOverwriteIntent as unknown as Record<string, unknown>,
    });

    const overwriteRes = await validateAndApplyRoomIntent(
      roomCode,
      staleOverwriteIntent,
      structuredClone(staleRoom),
    );
    expect(overwriteRes.ok).toBe(false);
    expect(fsSwapped.txWritePaths).toEqual([]);
    expect(fsSwapped.getRoom(roomCode).arena.attackerId).toBe('plr_bob:p2-mon-a');
    expect(fsSwapped.deleteDocPaths).toEqual([
      `rooms/${roomCode}/intents/${staleOverwriteIntent.id}`,
    ]);
  });

  it('validates combat intents exclusively inside transactions without stale outer preCheck rejections', async () => {
    const roomCode = 'GUARD-COMBAT-NO-PRECHECK';
    const liveRoom = makeRoom(roomCode);
    liveRoom.players['plr_alice'].team.push(makePokemon('p1-mon-b', 'Raichu'));

    // Caller passes a stale idle roomDoc where battle has not yet synced
    const staleIdleRoom = structuredClone(liveRoom);
    staleIdleRoom.arena.battleStatus = 'idle';
    staleIdleRoom.arena.attackerId = null;

    const switchIntent: RoomIntentDocument = {
      id: 'int-switch-fresh',
      kind: 'arena_switch_combatant',
      playerId: 'plr_alice',
      authUid: 'uid-alice',
      status: 'pending',
      createdAt: 3301,
      payload: {
        payload: {
          side: 'attacker',
          nextRefId: 'plr_alice:p1-mon-b',
          outgoingRefId: 'plr_alice:p1-mon-a',
        },
      },
    };

    const fs = createInMemoryFirestore({
      [`rooms/${roomCode}`]: liveRoom as unknown as Record<string, unknown>,
      [`rooms/${roomCode}/intents/${switchIntent.id}`]: switchIntent as unknown as Record<
        string,
        unknown
      >,
    });

    const res = await validateAndApplyRoomIntent(
      roomCode,
      switchIntent,
      staleIdleRoom,
    );

    expect(res).toEqual({ ok: true });
    expect(fs.getRoom(roomCode).arena.attackerId).toBe('plr_alice:p1-mon-b');
    expect(fs.txDeletePaths).toEqual([
      `rooms/${roomCode}/intents/${switchIntent.id}`,
    ]);
    expect(fs.deleteDocPaths).toEqual([]);
  });

  it('rejects bare colliding refId and isolates prefixed colliding refId in arena_patch_pokemon intents', async () => {
    const roomCode = 'GUARD-COLLISION-ISO';
    const baseRoom = buildFreshRoomDocument({
      roomCode,
      hostId: 'plr_master',
      masterUid: 'uid-master',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'init-master',
      now: 1000,
    });
    const attackerMon = {
      ...makePokemon('target-mon-1', 'AttackerMon'),
      currentHp: 10,
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 6,
        special: 2,
        insight: 2,
      },
    };
    const victimMon = {
      ...makePokemon('target-mon-1', 'VictimPikachu'),
      currentHp: 10,
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 6,
        special: 2,
        insight: 2,
      },
    };
    const wildMon = {
      ...makePokemon('target-mon-1', 'WildBoss'),
      isWild: true,
      currentHp: 12,
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 8,
        special: 2,
        insight: 2,
      },
    };
    const npcMon = {
      ...makePokemon('target-mon-1', 'NpcAce'),
      isWild: true,
      currentHp: 14,
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 10,
        special: 2,
        insight: 2,
      },
    };

    baseRoom.players = {
      plr_master: baseRoom.players.plr_master,
      plr_attacker: {
        playerId: 'plr_attacker',
        authUid: 'uid-attacker',
        trainerName: 'Attacker',
        trainerRank: 'starter',
        role: 'player',
        team: [attackerMon],
        joinedAt: 1000,
        updatedAt: 1000,
        lastPatchId: 'init-atk',
      },
      plr_victim: {
        playerId: 'plr_victim',
        authUid: 'uid-victim',
        trainerName: 'Victim',
        trainerRank: 'starter',
        role: 'player',
        team: [victimMon],
        joinedAt: 1000,
        updatedAt: 1000,
        lastPatchId: 'init-vic',
      },
    };
    baseRoom.wildRoster = [wildMon];
    baseRoom.npcRoster = [
      {
        id: 'npc-1',
        name: 'Boss',
        title: 'Capo',
        rank: 'starter',
        team: [npcMon],
      },
    ];
    baseRoom.arena.battleStatus = 'active';
    baseRoom.arena.attackerId = 'plr_attacker:target-mon-1';
    baseRoom.arena.defenderId = 'wild:target-mon-1';

    // Scenario A: bare colliding refId must be rejected with zero room writes
    const bareIntent: RoomIntentDocument = {
      id: 'int-collision-bare',
      kind: 'arena_patch_pokemon',
      playerId: 'plr_attacker',
      authUid: 'uid-attacker',
      status: 'pending',
      createdAt: 4001,
      payload: {
        refId: 'target-mon-1',
        patch: { nickname: 'CANARY_OVERWRITE', currentHp: 0 },
      },
    };

    const fsBare = createInMemoryFirestore({
      [`rooms/${roomCode}`]: baseRoom as unknown as Record<string, unknown>,
      [`rooms/${roomCode}/intents/${bareIntent.id}`]: bareIntent as unknown as Record<
        string,
        unknown
      >,
    });

    const bareRes = await validateAndApplyRoomIntent(
      roomCode,
      bareIntent,
      structuredClone(baseRoom),
    );
    expect(bareRes.ok).toBe(false);
    expect(fsBare.txWritePaths).toEqual([]);
    const roomAfterBare = fsBare.getRoom(roomCode);
    expect(roomAfterBare.players.plr_attacker.team[0].nickname).toBe('AttackerMon');
    expect(roomAfterBare.players.plr_victim.team[0].nickname).toBe('VictimPikachu');
    expect(roomAfterBare.players.plr_victim.team[0].currentHp).toBe(10);
    expect(roomAfterBare.wildRoster[0].nickname).toBe('WildBoss');
    expect(roomAfterBare.wildRoster[0].currentHp).toBe(12);
    expect(roomAfterBare.npcRoster?.[0].team[0].nickname).toBe('NpcAce');
    expect(roomAfterBare.npcRoster?.[0].team[0].currentHp).toBe(14);

    // Scenario B: prefixed colliding refId updates ONLY plr_attacker's team
    const prefixedIntent: RoomIntentDocument = {
      id: 'int-collision-prefixed',
      kind: 'arena_patch_pokemon',
      playerId: 'plr_attacker',
      authUid: 'uid-attacker',
      status: 'pending',
      createdAt: 4002,
      payload: {
        refId: 'plr_attacker:target-mon-1',
        patch: { nickname: 'CANARY_OVERWRITE', currentHp: 0 },
      },
    };

    const fsPrefixed = createInMemoryFirestore({
      [`rooms/${roomCode}`]: baseRoom as unknown as Record<string, unknown>,
      [`rooms/${roomCode}/intents/${prefixedIntent.id}`]:
        prefixedIntent as unknown as Record<string, unknown>,
    });

    const prefixedRes = await validateAndApplyRoomIntent(
      roomCode,
      prefixedIntent,
      structuredClone(baseRoom),
    );
    expect(prefixedRes).toEqual({ ok: true });
    const roomAfterPrefixed = fsPrefixed.getRoom(roomCode);
    expect(roomAfterPrefixed.players.plr_attacker.team[0].nickname).toBe(
      'CANARY_OVERWRITE',
    );
    expect(roomAfterPrefixed.players.plr_attacker.team[0].currentHp).toBe(0);
    expect(roomAfterPrefixed.players.plr_victim.team[0].nickname).toBe(
      'VictimPikachu',
    );
    expect(roomAfterPrefixed.players.plr_victim.team[0].currentHp).toBe(10);
    expect(roomAfterPrefixed.wildRoster[0].nickname).toBe('WildBoss');
    expect(roomAfterPrefixed.wildRoster[0].currentHp).toBe(12);
    expect(roomAfterPrefixed.npcRoster?.[0].team[0].nickname).toBe('NpcAce');
    expect(roomAfterPrefixed.npcRoster?.[0].team[0].currentHp).toBe(14);
  });
});
