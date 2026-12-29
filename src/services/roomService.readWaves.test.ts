import { beforeEach, describe, expect, it, vi } from 'vitest';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  onSnapshot: vi.fn(),
  getDocs: vi.fn(),
  deleteDoc: vi.fn(),
}));

const authMocks = vi.hoisted(() => ({
  authInstance: {
    currentUser: { uid: 'test-anon-uid' } as { uid: string } | null,
  },
  signInAnonymously: vi.fn(async () => ({
    user: { uid: 'test-anon-uid' },
  })),
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    runTransaction: firestoreMocks.runTransaction,
    updateDoc: firestoreMocks.updateDoc,
    onSnapshot: firestoreMocks.onSnapshot,
    getDocs: firestoreMocks.getDocs,
    deleteDoc: firestoreMocks.deleteDoc,
  };
});

vi.mock('firebase/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/auth')>();
  return {
    ...actual,
    initializeAuth: () => authMocks.authInstance,
    signInAnonymously: (...args: unknown[]) =>
      authMocks.signInAnonymously(...(args as [])),
  };
});

import {
  bindRoomPlayerSeatTransaction,
  getRoomIntentDocRef,
  grantRoomGroupRewardTransaction,
  joinLiveRoom,
  markRoomPokedexTransaction,
  mutateRoomMapStateTransaction,
  patchRoomMapTokenWithSheetTransaction,
  releaseRoomPlayerSeatTransaction,
  restoreRoomFromSnapshotTransaction,
  transferRoomMoneyTransaction,
  updateOwnPlayerEntryTransaction,
  validateAndApplyRoomIntent,
  type RoomIntentDocument,
  type RoomTransactionIntentGuard,
} from './roomService';
import {
  applyUpsertMapToken,
  createDefaultRoomMapState,
  exportLiveRoomSnapshotJson,
  parseLiveRoomSnapshotJson,
  type RoomDocument,
} from './roomHelpers';
import { makeTestRoomDoc } from './firestoreTestHarness';
import type { MapToken, RoomMapSecretsDocument } from '../types';

function getDocPath(ref: unknown): string {
  if (ref && typeof ref === 'object' && 'path' in ref) {
    return String((ref as { path: unknown }).path);
  }
  return '';
}

interface WaveProbeOptions {
  roomDoc: RoomDocument | null;
  secretsDoc?: RoomMapSecretsDocument | null;
  secretsError?: Error | null;
  intents?: Record<string, Record<string, unknown>>;
  intentError?: Error | null;
  subcollectionPlayers?: Record<string, Record<string, unknown>>;
  playerErrors?: Record<string, Error>;
  prefetchedPlayerIds?: string[];
  delayMs?: number;
}

interface WaveProbeResult {
  waves: string[][];
  txUpdateCalls: Array<{ path: string; data: Record<string, unknown> }>;
  txSetCalls: Array<{ path: string; data: Record<string, unknown> }>;
  txDeleteCalls: string[];
  readAfterWriteViolations: string[];
}

function setupWaveProbe(
  roomCode: string,
  options: WaveProbeOptions,
): WaveProbeResult {
  const delayMs = options.delayMs ?? 15;
  const subPlayers = new Map(
    Object.entries(options.subcollectionPlayers ?? {}).map(([k, v]) => [
      k,
      structuredClone(v),
    ]),
  );
  const prefetchedIds =
    options.prefetchedPlayerIds ?? Array.from(subPlayers.keys());

  const probe: WaveProbeResult = {
    waves: [],
    txUpdateCalls: [],
    txSetCalls: [],
    txDeleteCalls: [],
    readAfterWriteViolations: [],
  };

  firestoreMocks.getDocs.mockImplementation(async (colRef: unknown) => {
    const path = getDocPath(colRef);
    if (path === `rooms/${roomCode}/players`) {
      return {
        docs: prefetchedIds.map((id) => ({
          id,
          data: () => structuredClone(subPlayers.get(id) ?? {}),
        })),
      };
    }
    return { docs: [] };
  });

  firestoreMocks.runTransaction.mockImplementationOnce(
    async (_db: unknown, callback: (tx: unknown) => Promise<unknown>) => {
      let inFlightReads = 0;
      let hasWritten = false;

      const tx = {
        get: vi.fn(async (ref: unknown) => {
          const path = getDocPath(ref);
          if (hasWritten) {
            probe.readAfterWriteViolations.push(path);
          }
          if (inFlightReads === 0) {
            probe.waves.push([]);
          }
          probe.waves[probe.waves.length - 1].push(path);
          inFlightReads += 1;
          try {
            await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
          } finally {
            inFlightReads -= 1;
          }

          if (path === `rooms/${roomCode}`) {
            return {
              exists: () => options.roomDoc !== null,
              data: () =>
                options.roomDoc ? structuredClone(options.roomDoc) : undefined,
            };
          }
          if (path === `rooms/${roomCode}/masterPrivate/mapSecrets`) {
            if (options.secretsError) {
              throw options.secretsError;
            }
            return {
              exists: () => options.secretsDoc != null,
              data: () =>
                options.secretsDoc
                  ? structuredClone(options.secretsDoc)
                  : undefined,
            };
          }
          const intentPrefix = `rooms/${roomCode}/intents/`;
          if (path.startsWith(intentPrefix)) {
            if (options.intentError) {
              throw options.intentError;
            }
            const intentId = path.slice(intentPrefix.length);
            const intentEntry = options.intents?.[intentId];
            return {
              exists: () => intentEntry !== undefined,
              data: () =>
                intentEntry ? structuredClone(intentEntry) : undefined,
            };
          }
          const playerPrefix = `rooms/${roomCode}/players/`;
          if (path.startsWith(playerPrefix)) {
            const pid = path.slice(playerPrefix.length);
            const playerErr = options.playerErrors?.[pid];
            if (playerErr) {
              throw playerErr;
            }
            const entry = subPlayers.get(pid);
            return {
              exists: () => entry !== undefined,
              data: () => (entry ? structuredClone(entry) : undefined),
            };
          }
          return { exists: () => false, data: () => undefined };
        }),
        update: vi.fn((ref: unknown, data: Record<string, unknown>) => {
          hasWritten = true;
          probe.txUpdateCalls.push({
            path: getDocPath(ref),
            data: structuredClone(data),
          });
        }),
        set: vi.fn((ref: unknown, data: Record<string, unknown>) => {
          hasWritten = true;
          probe.txSetCalls.push({
            path: getDocPath(ref),
            data: structuredClone(data),
          });
        }),
        delete: vi.fn((ref: unknown) => {
          hasWritten = true;
          probe.txDeleteCalls.push(getDocPath(ref));
        }),
      };

      return callback(tx);
    },
  );

  return probe;
}

function makeRoomWithMapToken(roomCode = 'PIKA-4821'): {
  roomDoc: RoomDocument;
  mapId: string;
  trainerTokenId: string;
  pokemonTokenId: string;
} {
  const base = makeTestRoomDoc({ roomCode });
  let mapState = createDefaultRoomMapState(1000);
  const mapId = mapState.activeMapId;
  const trainerToken: MapToken = {
    id: 'tok_alice_trainer',
    kind: 'trainer',
    name: 'Alice',
    affiliation: 'ally',
    ownerPlayerId: 'plr_alice',
    x: 20,
    y: 20,
    size: 1,
    currentHp: 5,
    maxHp: 5,
    currentWill: 5,
    maxWill: 5,
    movementCells: 4,
    initiative: 5,
    statuses: [],
  };
  const pokemonToken: MapToken = {
    id: 'tok_alice_bulba',
    kind: 'pokemon',
    name: 'Bulba Alice',
    affiliation: 'ally',
    ownerPlayerId: 'plr_alice',
    x: 30,
    y: 30,
    size: 1,
    currentHp: 6,
    maxHp: 6,
    currentWill: 5,
    maxWill: 5,
    movementCells: 4,
    initiative: 5,
    statuses: [],
  };
  mapState = applyUpsertMapToken(mapState, mapId, trainerToken, 1001, {
    role: 'master',
  });
  mapState = applyUpsertMapToken(mapState, mapId, pokemonToken, 1002, {
    role: 'master',
  });
  return {
    roomDoc: {
      ...base,
      mapState,
    },
    mapId,
    trainerTokenId: trainerToken.id,
    pokemonTokenId: pokemonToken.id,
  };
}

function makePermissionDeniedError(): Error & { code: string } {
  const err = new Error('Missing or insufficient permissions.') as Error & {
    code: string;
  };
  err.code = 'permission-denied';
  return err;
}

describe('Shared parallel transactional read loader (read waves & missing-room semantics)', () => {
  beforeEach(() => {
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.onSnapshot.mockReset();
    firestoreMocks.getDocs.mockReset();
    firestoreMocks.deleteDoc.mockReset();
    authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };
    authMocks.signInAnonymously.mockReset();
    authMocks.signInAnonymously.mockImplementation(async () => ({
      user: { uid: 'test-anon-uid' },
    }));
  });

  describe('Single-wave parallel tx.get execution', () => {
    it('completes mutateRoomMapStateTransaction (publicOnly: false) in 1 tx.get wave including txValidation players', async () => {
      const { roomDoc } = makeRoomWithMapToken('PIKA-4821');
      const probe = setupWaveProbe('PIKA-4821', {
        roomDoc,
        secretsDoc: { version: 1, scenes: {}, updatedAt: 1000 },
        subcollectionPlayers: {
          plr_alice: roomDoc.players.plr_alice as unknown as Record<string, unknown>,
        },
      });

      const res = await mutateRoomMapStateTransaction(
        'PIKA-4821',
        (prev) => ({ ...prev, updatedAt: Date.now() }),
        {
          publicOnly: false,
          txValidation: {
            playerIds: ['plr_alice'],
            validate: (doc) => ({ ok: Boolean(doc.players.plr_alice) }),
          },
        },
      );

      expect(res).not.toBeNull();
      expect(probe.waves).toHaveLength(1);
      expect(new Set(probe.waves[0])).toEqual(
        new Set([
          'rooms/PIKA-4821',
          'rooms/PIKA-4821/masterPrivate/mapSecrets',
          'rooms/PIKA-4821/players/plr_alice',
        ]),
      );
      expect(probe.readAfterWriteViolations).toEqual([]);
    });

    it('completes updateOwnPlayerEntryTransaction in 1 tx.get wave and preserves tx.update vs tx.set branching', async () => {
      const roomDoc = makeTestRoomDoc({ roomCode: 'PIKA-4821' });
      authMocks.authInstance.currentUser = { uid: 'alice-uid' };

      // Case A: subcollection player doc exists -> uses tx.update
      const probeExisting = setupWaveProbe('PIKA-4821', {
        roomDoc,
        subcollectionPlayers: {
          plr_alice: roomDoc.players.plr_alice as unknown as Record<string, unknown>,
        },
      });
      const resUpdate = await updateOwnPlayerEntryTransaction(
        'PIKA-4821',
        'plr_alice',
        (player) => ({
          nextPlayer: { ...player, money: (player.money ?? 0) + 100 },
          result: true,
        }),
      );
      expect(resUpdate).toBe(true);
      expect(probeExisting.waves).toHaveLength(1);
      expect(new Set(probeExisting.waves[0])).toEqual(
        new Set(['rooms/PIKA-4821', 'rooms/PIKA-4821/players/plr_alice']),
      );
      expect(probeExisting.txUpdateCalls).toHaveLength(1);
      expect(probeExisting.txSetCalls).toHaveLength(0);
      expect(probeExisting.readAfterWriteViolations).toEqual([]);

      // Case B: subcollection player doc does NOT exist -> uses tx.set
      const probeMissingSub = setupWaveProbe('PIKA-4821', {
        roomDoc,
        subcollectionPlayers: {},
      });
      const resSet = await updateOwnPlayerEntryTransaction(
        'PIKA-4821',
        'plr_alice',
        (player) => ({
          nextPlayer: { ...player, money: (player.money ?? 0) + 50 },
          result: true,
        }),
      );
      expect(resSet).toBe(true);
      expect(probeMissingSub.waves).toHaveLength(1);
      expect(new Set(probeMissingSub.waves[0])).toEqual(
        new Set(['rooms/PIKA-4821', 'rooms/PIKA-4821/players/plr_alice']),
      );
      expect(probeMissingSub.txSetCalls).toHaveLength(1);
      expect(probeMissingSub.txUpdateCalls).toHaveLength(0);
      expect(probeMissingSub.readAfterWriteViolations).toEqual([]);
    });

    it('completes patchRoomMapTokenWithSheetTransaction (player_trainer) in 1 tx.get wave', async () => {
      const { roomDoc, mapId, trainerTokenId } = makeRoomWithMapToken('PIKA-4821');
      const probe = setupWaveProbe('PIKA-4821', {
        roomDoc,
        secretsDoc: { version: 1, scenes: {}, updatedAt: 1000 },
        subcollectionPlayers: {
          plr_alice: roomDoc.players.plr_alice as unknown as Record<string, unknown>,
        },
      });

      const res = await patchRoomMapTokenWithSheetTransaction(
        'PIKA-4821',
        mapId,
        trainerTokenId,
        { x: 45, y: 55 },
        {
          kind: 'player_trainer',
          targetPlayerId: 'plr_alice',
          trainerPatch: { money: 750 },
        },
        { role: 'master' },
      );

      expect(res.ok).toBe(true);
      expect(probe.waves).toHaveLength(1);
      expect(new Set(probe.waves[0])).toEqual(
        new Set([
          'rooms/PIKA-4821',
          'rooms/PIKA-4821/masterPrivate/mapSecrets',
          'rooms/PIKA-4821/players/plr_alice',
        ]),
      );
      expect(probe.readAfterWriteViolations).toEqual([]);
    });

    it('completes patchRoomMapTokenWithSheetTransaction (pokemon with prefixed and prefetched bare refId) in 1 tx.get wave', async () => {
      const { roomDoc, mapId, pokemonTokenId } = makeRoomWithMapToken('PIKA-4821');
      const subcollectionPlayers: Record<string, Record<string, unknown>> = {};
      for (const [pid, entry] of Object.entries(roomDoc.players)) {
        subcollectionPlayers[pid] = entry as unknown as Record<string, unknown>;
      }

      // Prefixed refId (`plr_alice:starter-bulbasaur`)
      const probePrefixed = setupWaveProbe('PIKA-4821', {
        roomDoc,
        secretsDoc: { version: 1, scenes: {}, updatedAt: 1000 },
        subcollectionPlayers,
      });
      const resPrefixed = await patchRoomMapTokenWithSheetTransaction(
        'PIKA-4821',
        mapId,
        pokemonTokenId,
        { currentHp: 4 },
        {
          kind: 'pokemon',
          refId: 'plr_alice:starter-bulbasaur',
          patch: { currentHp: 4 },
        },
        { role: 'master' },
      );
      expect(resPrefixed.ok).toBe(true);
      expect(probePrefixed.waves).toHaveLength(1);
      expect(new Set(probePrefixed.waves[0])).toEqual(
        new Set([
          'rooms/PIKA-4821',
          'rooms/PIKA-4821/masterPrivate/mapSecrets',
          'rooms/PIKA-4821/players/plr_alice',
        ]),
      );
      expect(probePrefixed.readAfterWriteViolations).toEqual([]);

      // Bare refId (`starter-bulbasaur`) with prefetched subcollection players covering all players
      const probeBare = setupWaveProbe('PIKA-4821', {
        roomDoc,
        secretsDoc: { version: 1, scenes: {}, updatedAt: 1000 },
        subcollectionPlayers,
      });
      const resBare = await patchRoomMapTokenWithSheetTransaction(
        'PIKA-4821',
        mapId,
        pokemonTokenId,
        { currentHp: 3 },
        {
          kind: 'pokemon',
          refId: 'starter-bulbasaur',
          patch: { currentHp: 3 },
        },
        { role: 'master' },
      );
      expect(resBare.ok).toBe(true);
      expect(probeBare.waves).toHaveLength(1);
      expect(probeBare.waves[0]).toContain('rooms/PIKA-4821');
      expect(probeBare.waves[0]).toContain(
        'rooms/PIKA-4821/masterPrivate/mapSecrets',
      );
      expect(probeBare.waves[0]).toContain('rooms/PIKA-4821/players/plr_alice');
      expect(probeBare.readAfterWriteViolations).toEqual([]);
    });

    it('completes targeted runRoomTransaction callers (playerIds and covered allPlayers) in 1 tx.get wave', async () => {
      const roomDoc = makeTestRoomDoc({ roomCode: 'PIKA-4821' });
      const subcollectionPlayers: Record<string, Record<string, unknown>> = {};
      for (const [pid, entry] of Object.entries(roomDoc.players)) {
        subcollectionPlayers[pid] = entry as unknown as Record<string, unknown>;
      }

      // Targeted playerIds caller (grantRoomGroupRewardTransaction)
      const probeStatic = setupWaveProbe('PIKA-4821', {
        roomDoc,
        subcollectionPlayers,
      });
      const rewardRes = await grantRoomGroupRewardTransaction(
        'PIKA-4821',
        ['plr_alice'],
        { moneyDelta: 200 },
      );
      expect(rewardRes.affectedCount).toBe(1);
      expect(probeStatic.waves).toHaveLength(1);
      expect(new Set(probeStatic.waves[0])).toEqual(
        new Set(['rooms/PIKA-4821', 'rooms/PIKA-4821/players/plr_alice']),
      );
      expect(probeStatic.readAfterWriteViolations).toEqual([]);

      // allPlayers caller (markRoomPokedexTransaction with 'all') covered by prefetched subcollection IDs
      const probeAll = setupWaveProbe('PIKA-4821', {
        roomDoc,
        subcollectionPlayers,
      });
      const dexRes = await markRoomPokedexTransaction('PIKA-4821', 'all', {
        seenSpeciesIds: ['pikachu'],
      });
      expect(dexRes).not.toBeNull();
      expect(probeAll.waves).toHaveLength(1);
      expect(probeAll.waves[0]).toContain('rooms/PIKA-4821');
      for (const pid of Object.keys(roomDoc.players)) {
        expect(probeAll.waves[0]).toContain(`rooms/PIKA-4821/players/${pid}`);
      }
      expect(probeAll.readAfterWriteViolations).toEqual([]);
    });

    it('completes joinLiveRoom, restoreRoomFromSnapshotTransaction, releaseRoomPlayerSeatTransaction, and bindRoomPlayerSeatTransaction in 1 tx.get wave when prefetched players cover root players', async () => {
      const roomDoc = makeTestRoomDoc({ roomCode: 'PIKA-4821-7K9M-2X4Q' });
      const subcollectionPlayers: Record<string, Record<string, unknown>> = {};
      for (const [pid, entry] of Object.entries(roomDoc.players)) {
        subcollectionPlayers[pid] = entry as unknown as Record<string, unknown>;
      }

      // 1. joinLiveRoom
      authMocks.authInstance.currentUser = { uid: 'alice-uid' };
      const probeJoin = setupWaveProbe('PIKA-4821-7K9M-2X4Q', {
        roomDoc,
        subcollectionPlayers,
      });
      const joinRes = await joinLiveRoom({
        roomCode: 'PIKA-4821-7K9M-2X4Q',
        playerId: 'plr_alice',
        trainerName: 'Alice',
        trainerRank: 'rookie',
      });
      expect(joinRes.ok).toBe(true);
      expect(probeJoin.waves).toHaveLength(1);
      expect(probeJoin.waves[0]).toContain('rooms/PIKA-4821-7K9M-2X4Q');
      expect(probeJoin.waves[0]).toContain(
        'rooms/PIKA-4821-7K9M-2X4Q/players/plr_alice',
      );
      expect(probeJoin.readAfterWriteViolations).toEqual([]);

      // 2. restoreRoomFromSnapshotTransaction
      authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };
      const parsedSnapshot = parseLiveRoomSnapshotJson(
        exportLiveRoomSnapshotJson(roomDoc),
      );
      if (!parsedSnapshot.ok) {
        throw new Error(`Unexpected invalid test snapshot: ${parsedSnapshot.error}`);
      }
      const snapshot = parsedSnapshot.snapshot;
      const probeRestore = setupWaveProbe('PIKA-4821-7K9M-2X4Q', {
        roomDoc,
        subcollectionPlayers,
      });
      const restoreRes = await restoreRoomFromSnapshotTransaction(
        'PIKA-4821-7K9M-2X4Q',
        snapshot,
        { offloadMapAssets: false },
      );
      expect(restoreRes.ok).toBe(true);
      expect(probeRestore.waves).toHaveLength(1);
      expect(probeRestore.waves[0]).toContain('rooms/PIKA-4821-7K9M-2X4Q');
      expect(probeRestore.waves[0]).toContain(
        'rooms/PIKA-4821-7K9M-2X4Q/players/plr_alice',
      );
      expect(probeRestore.readAfterWriteViolations).toEqual([]);

      // 3. releaseRoomPlayerSeatTransaction
      const probeRelease = setupWaveProbe('PIKA-4821-7K9M-2X4Q', {
        roomDoc,
        subcollectionPlayers,
      });
      const releaseRes = await releaseRoomPlayerSeatTransaction(
        'PIKA-4821-7K9M-2X4Q',
        'plr_alice',
      );
      expect(releaseRes.ok).toBe(true);
      expect(probeRelease.waves).toHaveLength(1);
      expect(new Set(probeRelease.waves[0])).toEqual(
        new Set([
          'rooms/PIKA-4821-7K9M-2X4Q',
          'rooms/PIKA-4821-7K9M-2X4Q/players/plr_alice',
        ]),
      );
      expect(probeRelease.readAfterWriteViolations).toEqual([]);

      // 4. bindRoomPlayerSeatTransaction
      const unboundRoomDoc = structuredClone(roomDoc);
      delete unboundRoomDoc.players.plr_alice.authUid;
      const unboundSubPlayers = structuredClone(subcollectionPlayers);
      unboundSubPlayers.plr_alice.authUid = null;
      const probeBind = setupWaveProbe('PIKA-4821-7K9M-2X4Q', {
        roomDoc: unboundRoomDoc,
        subcollectionPlayers: unboundSubPlayers,
      });
      const bindRes = await bindRoomPlayerSeatTransaction(
        'PIKA-4821-7K9M-2X4Q',
        'plr_alice',
        'new-alice-uid',
      );
      expect(bindRes.ok).toBe(true);
      expect(probeBind.waves).toHaveLength(1);
      expect(probeBind.waves[0]).toContain('rooms/PIKA-4821-7K9M-2X4Q');
      expect(probeBind.waves[0]).toContain(
        'rooms/PIKA-4821-7K9M-2X4Q/players/plr_alice',
      );
      expect(probeBind.readAfterWriteViolations).toEqual([]);
    });
  });

  describe('Missing-room and mapSecrets error semantics under firestore.rules', () => {
    it('returns null from mutateRoomMapStateTransaction when room is missing and mapSecrets rejects with permission-denied', async () => {
      const probe = setupWaveProbe('MISSING-01', {
        roomDoc: null,
        secretsError: makePermissionDeniedError(),
      });

      const res = await mutateRoomMapStateTransaction(
        'MISSING-01',
        (prev) => prev,
        { publicOnly: false },
      );

      expect(res).toBeNull();
      expect(probe.waves).toHaveLength(1);
      expect(new Set(probe.waves[0])).toEqual(
        new Set([
          'rooms/MISSING-01',
          'rooms/MISSING-01/masterPrivate/mapSecrets',
        ]),
      );
    });

    it('returns missing-room result from patchRoomMapTokenWithSheetTransaction when room is missing and mapSecrets rejects with permission-denied', async () => {
      const probe = setupWaveProbe('MISSING-02', {
        roomDoc: null,
        secretsError: makePermissionDeniedError(),
      });

      const res = await patchRoomMapTokenWithSheetTransaction(
        'MISSING-02',
        'map-1',
        'tok-1',
        { x: 10, y: 10 },
        {
          kind: 'player_trainer',
          targetPlayerId: 'plr_alice',
          trainerPatch: { money: 100 },
        },
        { role: 'master' },
      );

      expect(res).toEqual({
        ok: false,
        mapState: null,
        reason: 'Stanza non trovata.',
      });
      expect(probe.waves).toHaveLength(1);
      expect(new Set(probe.waves[0])).toEqual(
        new Set([
          'rooms/MISSING-02',
          'rooms/MISSING-02/masterPrivate/mapSecrets',
          'rooms/MISSING-02/players/plr_alice',
        ]),
      );
    });

    it('rethrows mapSecrets errors unchanged from mutateRoomMapStateTransaction when room exists', async () => {
      const { roomDoc } = makeRoomWithMapToken('PIKA-4821');
      const secretsErr = makePermissionDeniedError();
      setupWaveProbe('PIKA-4821', {
        roomDoc,
        secretsError: secretsErr,
      });

      await expect(
        mutateRoomMapStateTransaction('PIKA-4821', (prev) => prev, {
          publicOnly: false,
        }),
      ).rejects.toBe(secretsErr);
    });

    it('rethrows mapSecrets errors unchanged from patchRoomMapTokenWithSheetTransaction when room exists', async () => {
      const { roomDoc, mapId, trainerTokenId } = makeRoomWithMapToken('PIKA-4821');
      const secretsErr = makePermissionDeniedError();
      setupWaveProbe('PIKA-4821', {
        roomDoc,
        secretsError: secretsErr,
      });

      await expect(
        patchRoomMapTokenWithSheetTransaction(
          'PIKA-4821',
          mapId,
          trainerTokenId,
          { x: 12, y: 12 },
          {
            kind: 'player_trainer',
            targetPlayerId: 'plr_alice',
            trainerPatch: { money: 250 },
          },
          { role: 'master' },
        ),
      ).rejects.toBe(secretsErr);
    });
  });

  describe('Conditional Wave 2 fallback and player ID sanitization', () => {
    it('fetches unprefetched legacy root-only player keys in Wave 2 without re-reading Wave 1 player IDs', async () => {
      const roomDoc = makeTestRoomDoc({ roomCode: 'PIKA-4821' });
      const legacyPlayer = structuredClone(roomDoc.players.plr_alice);
      legacyPlayer.playerId = 'plr_legacy';
      legacyPlayer.trainerName = 'Legacy Brock';
      roomDoc.players.plr_legacy = legacyPlayer;

      // Prefetch covers all existing subcollection players, NOT plr_legacy
      const existingPlayerIds = Object.keys(roomDoc.players).filter(
        (pid) => pid !== 'plr_legacy',
      );
      const subcollectionPlayers: Record<string, Record<string, unknown>> = {};
      for (const pid of existingPlayerIds) {
        subcollectionPlayers[pid] = roomDoc.players[pid] as unknown as Record<
          string,
          unknown
        >;
      }
      const probe = setupWaveProbe('PIKA-4821', {
        roomDoc,
        subcollectionPlayers,
        prefetchedPlayerIds: existingPlayerIds,
      });

      const res = await markRoomPokedexTransaction('PIKA-4821', 'all', {
        seenSpeciesIds: ['charmander'],
      });

      expect(res).not.toBeNull();
      expect(probe.waves).toHaveLength(2);
      expect(new Set(probe.waves[0])).toEqual(
        new Set([
          'rooms/PIKA-4821',
          ...existingPlayerIds.map((pid) => `rooms/PIKA-4821/players/${pid}`),
        ]),
      );
      // Wave 2 fetches ONLY the unprefetched legacy player key (no duplicate Wave 1 reads)
      expect(probe.waves[1]).toEqual(['rooms/PIKA-4821/players/plr_legacy']);
      expect(probe.readAfterWriteViolations).toEqual([]);
    });

    it('filters unsafe player IDs before building player document references', async () => {
      const roomDoc = makeTestRoomDoc({ roomCode: 'PIKA-4821' });
      const probe = setupWaveProbe('PIKA-4821', {
        roomDoc,
        subcollectionPlayers: {
          plr_alice: roomDoc.players.plr_alice as unknown as Record<string, unknown>,
        },
      });

      await grantRoomGroupRewardTransaction(
        'PIKA-4821',
        ['plr_alice', '../evil', 'bad.id', '__proto__', ''],
        { moneyDelta: 10 },
      );

      expect(probe.waves).toHaveLength(1);
      expect(new Set(probe.waves[0])).toEqual(
        new Set(['rooms/PIKA-4821', 'rooms/PIKA-4821/players/plr_alice']),
      );
    });
  });

  describe('Wave 1 intentGuard folding across Master transaction entry points', () => {
    it('batches intentRef into Wave 1 across all four Master transaction entry points (1 serial wave for Wave-1-only intents)', async () => {
      const roomCode = 'PIKA-4821';
      const { roomDoc, mapId, trainerTokenId } = makeRoomWithMapToken(roomCode);
      const subcollectionPlayers: Record<string, Record<string, unknown>> = {};
      for (const [pid, entry] of Object.entries(roomDoc.players)) {
        subcollectionPlayers[pid] = entry as unknown as Record<string, unknown>;
      }

      const makePendingIntent = (id: string) => ({
        id,
        status: 'pending',
      });

      // 1. runRoomTransaction (via transferRoomMoneyTransaction)
      const intent1Ref = getRoomIntentDocRef(roomCode, 'int-run-tx');
      let attemptStarts = 0;
      const probeRun = setupWaveProbe(roomCode, {
        roomDoc,
        intents: { 'int-run-tx': makePendingIntent('int-run-tx') },
        subcollectionPlayers,
      });
      const transferRes = await transferRoomMoneyTransaction(
        roomCode,
        'plr_alice',
        'plr_bob',
        100,
        {
          intentGuard: {
            intentRef: intent1Ref,
            onAttemptStart: () => {
              attemptStarts += 1;
            },
          },
        },
      );
      expect(transferRes.ok).toBe(true);
      expect(attemptStarts).toBe(1);
      expect(probeRun.waves).toHaveLength(1);
      expect(new Set(probeRun.waves[0])).toEqual(
        new Set([
          `rooms/${roomCode}/intents/int-run-tx`,
          `rooms/${roomCode}`,
          `rooms/${roomCode}/players/plr_alice`,
          `rooms/${roomCode}/players/plr_bob`,
        ]),
      );
      expect(probeRun.readAfterWriteViolations).toEqual([]);

      // 2. mutateRoomMapStateTransaction
      const intent2Ref = getRoomIntentDocRef(roomCode, 'int-map-mutate');
      const probeMap = setupWaveProbe(roomCode, {
        roomDoc,
        secretsDoc: { version: 1, scenes: {}, updatedAt: 1000 },
        intents: { 'int-map-mutate': makePendingIntent('int-map-mutate') },
        subcollectionPlayers,
      });
      const mapRes = await mutateRoomMapStateTransaction(
        roomCode,
        (prev) => ({ ...prev, updatedAt: Date.now() }),
        {
          publicOnly: false,
          intentGuard: { intentRef: intent2Ref },
          txValidation: {
            playerIds: ['plr_alice'],
            validate: (doc) => ({ ok: Boolean(doc.players.plr_alice) }),
          },
        },
      );
      expect(mapRes).not.toBeNull();
      expect(probeMap.waves).toHaveLength(1);
      expect(new Set(probeMap.waves[0])).toEqual(
        new Set([
          `rooms/${roomCode}/intents/int-map-mutate`,
          `rooms/${roomCode}`,
          `rooms/${roomCode}/masterPrivate/mapSecrets`,
          `rooms/${roomCode}/players/plr_alice`,
        ]),
      );
      expect(probeMap.readAfterWriteViolations).toEqual([]);

      // 3. patchRoomMapTokenWithSheetTransaction
      const intent3Ref = getRoomIntentDocRef(roomCode, 'int-sheet-patch');
      const probeSheet = setupWaveProbe(roomCode, {
        roomDoc,
        secretsDoc: { version: 1, scenes: {}, updatedAt: 1000 },
        intents: { 'int-sheet-patch': makePendingIntent('int-sheet-patch') },
        subcollectionPlayers,
      });
      const sheetRes = await patchRoomMapTokenWithSheetTransaction(
        roomCode,
        mapId,
        trainerTokenId,
        { x: 42, y: 42 },
        {
          kind: 'player_trainer',
          targetPlayerId: 'plr_alice',
          trainerPatch: { money: 800 },
        },
        { role: 'master' },
        { intentGuard: { intentRef: intent3Ref } },
      );
      expect(sheetRes.ok).toBe(true);
      expect(probeSheet.waves).toHaveLength(1);
      expect(new Set(probeSheet.waves[0])).toEqual(
        new Set([
          `rooms/${roomCode}/intents/int-sheet-patch`,
          `rooms/${roomCode}`,
          `rooms/${roomCode}/masterPrivate/mapSecrets`,
          `rooms/${roomCode}/players/plr_alice`,
        ]),
      );
      expect(probeSheet.readAfterWriteViolations).toEqual([]);

      // 4. bindRoomPlayerSeatTransaction
      const unboundRoomDoc = structuredClone(roomDoc);
      delete unboundRoomDoc.players.plr_alice.authUid;
      const unboundSubPlayers = structuredClone(subcollectionPlayers);
      unboundSubPlayers.plr_alice.authUid = null;
      const intent4Ref = getRoomIntentDocRef(roomCode, 'int-bind-seat');
      const probeBind = setupWaveProbe(roomCode, {
        roomDoc: unboundRoomDoc,
        intents: { 'int-bind-seat': makePendingIntent('int-bind-seat') },
        subcollectionPlayers: unboundSubPlayers,
      });
      const bindRes = await bindRoomPlayerSeatTransaction(
        roomCode,
        'plr_alice',
        'new-alice-uid',
        { txOptions: { intentGuard: { intentRef: intent4Ref } } },
      );
      expect(bindRes.ok).toBe(true);
      expect(probeBind.waves).toHaveLength(1);
      expect(probeBind.waves[0]).toContain(
        `rooms/${roomCode}/intents/int-bind-seat`,
      );
      expect(probeBind.waves[0]).toContain(`rooms/${roomCode}`);
      expect(probeBind.waves[0]).toContain(
        `rooms/${roomCode}/players/plr_alice`,
      );
      expect(probeBind.readAfterWriteViolations).toEqual([]);
    });

    it('completes Wave-2 combat intents (extractActiveCombatPlayerIds) in 2 serial waves instead of 3', async () => {
      const roomCode = 'PIKA-4821';
      const roomDoc = makeTestRoomDoc({ roomCode });
      const secondAliceMon = structuredClone(roomDoc.players.plr_alice.team[0]);
      secondAliceMon.instanceId = 'starter-ivysaur';
      secondAliceMon.nickname = 'Ivy Alice';
      roomDoc.players.plr_alice.team.push(secondAliceMon);

      roomDoc.arena.battleStatus = 'active';
      roomDoc.arena.attackerId = 'plr_alice:starter-bulbasaur';
      roomDoc.arena.defenderId = 'plr_bob:starter-charmander';

      const subcollectionPlayers: Record<string, Record<string, unknown>> = {};
      for (const [pid, entry] of Object.entries(roomDoc.players)) {
        subcollectionPlayers[pid] = entry as unknown as Record<string, unknown>;
      }

      const switchIntent: RoomIntentDocument = {
        id: 'int-combat-wave2',
        kind: 'arena_switch_combatant',
        playerId: 'plr_alice',
        authUid: 'alice-uid',
        status: 'pending',
        createdAt: 2000,
        payload: {
          payload: {
            side: 'attacker',
            nextRefId: 'plr_alice:starter-ivysaur',
            outgoingRefId: 'plr_alice:starter-bulbasaur',
          },
        },
      };

      const probe = setupWaveProbe(roomCode, {
        roomDoc,
        intents: {
          [switchIntent.id]: switchIntent as unknown as Record<string, unknown>,
        },
        subcollectionPlayers,
      });

      const res = await validateAndApplyRoomIntent(
        roomCode,
        switchIntent,
        structuredClone(roomDoc),
      );

      expect(res).toEqual({ ok: true });
      expect(probe.waves).toHaveLength(2);
      expect(new Set(probe.waves[0])).toEqual(
        new Set([
          `rooms/${roomCode}/intents/${switchIntent.id}`,
          `rooms/${roomCode}`,
          `rooms/${roomCode}/players/plr_alice`,
        ]),
      );
      expect(probe.waves[1]).toEqual([`rooms/${roomCode}/players/plr_bob`]);
      expect(probe.txDeleteCalls).toEqual([
        `rooms/${roomCode}/intents/${switchIntent.id}`,
      ]);
      expect(probe.readAfterWriteViolations).toEqual([]);
    });

    it('skips Wave 2 reads, performs zero writes, triggers onAlreadySettled, and preserves exact legacy reasons when intent is missing or non-pending', async () => {
      const roomCode = 'PIKA-4821';
      const { roomDoc, mapId, trainerTokenId } = makeRoomWithMapToken(roomCode);
      const legacyPlayer = structuredClone(roomDoc.players.plr_alice);
      legacyPlayer.playerId = 'plr_legacy';
      roomDoc.players.plr_legacy = legacyPlayer;
      delete roomDoc.players.plr_alice.authUid;

      const subcollectionPlayers: Record<string, Record<string, unknown>> = {
        plr_alice: roomDoc.players.plr_alice as unknown as Record<
          string,
          unknown
        >,
      };

      // 1. bindRoomPlayerSeatTransaction with non-pending intent skips Wave 2 for plr_legacy
      let bindSettled = false;
      const probeBind = setupWaveProbe(roomCode, {
        roomDoc,
        intents: {
          'int-already-applied': { id: 'int-already-applied', status: 'applied' },
        },
        subcollectionPlayers,
        prefetchedPlayerIds: ['plr_alice'],
      });
      const bindRes = await bindRoomPlayerSeatTransaction(
        roomCode,
        'plr_alice',
        'new-alice-uid',
        {
          txOptions: {
            intentGuard: {
              intentRef: getRoomIntentDocRef(roomCode, 'int-already-applied'),
              onAlreadySettled: () => {
                bindSettled = true;
              },
            },
          },
        },
      );
      expect(bindRes).toEqual({
        ok: false,
        reason: 'Intento già elaborato.',
      });
      expect(bindSettled).toBe(true);
      expect(probeBind.waves).toHaveLength(1);
      expect(probeBind.waves[0]).not.toContain(
        `rooms/${roomCode}/players/plr_legacy`,
      );
      expect(probeBind.txUpdateCalls).toEqual([]);
      expect(probeBind.txSetCalls).toEqual([]);
      expect(probeBind.txDeleteCalls).toEqual([]);

      // 2. patchRoomMapTokenWithSheetTransaction with missing intent returns exact legacy reason
      let sheetSettled = false;
      const probeSheet = setupWaveProbe(roomCode, {
        roomDoc,
        secretsDoc: { version: 1, scenes: {}, updatedAt: 1000 },
        intents: {},
        subcollectionPlayers,
      });
      const sheetRes = await patchRoomMapTokenWithSheetTransaction(
        roomCode,
        mapId,
        trainerTokenId,
        { x: 50, y: 50 },
        {
          kind: 'player_trainer',
          targetPlayerId: 'plr_alice',
          trainerPatch: { money: 999 },
        },
        { role: 'master' },
        {
          intentGuard: {
            intentRef: getRoomIntentDocRef(roomCode, 'int-missing-sheet'),
            onAlreadySettled: () => {
              sheetSettled = true;
            },
          },
        },
      );
      expect(sheetRes).toEqual({
        ok: false,
        mapState: null,
        reason: 'Intento già elaborato.',
      });
      expect(sheetSettled).toBe(true);
      expect(probeSheet.waves).toHaveLength(1);
      expect(probeSheet.txUpdateCalls).toEqual([]);
      expect(probeSheet.txSetCalls).toEqual([]);
      expect(probeSheet.txDeleteCalls).toEqual([]);

      // 3. Wave-2 combat intent that is already missing skips Wave 2 for plr_bob
      roomDoc.arena.battleStatus = 'active';
      roomDoc.arena.attackerId = 'plr_alice:starter-bulbasaur';
      roomDoc.arena.defenderId = 'plr_bob:starter-charmander';
      const missingCombatIntent: RoomIntentDocument = {
        id: 'int-missing-combat',
        kind: 'arena_switch_combatant',
        playerId: 'plr_alice',
        authUid: 'alice-uid',
        status: 'pending',
        createdAt: 2001,
        payload: {
          payload: {
            side: 'attacker',
            nextRefId: 'plr_alice:starter-bulbasaur',
            outgoingRefId: 'plr_alice:starter-bulbasaur',
          },
        },
      };
      const probeCombat = setupWaveProbe(roomCode, {
        roomDoc,
        intents: {},
        subcollectionPlayers,
      });
      const combatRes = await validateAndApplyRoomIntent(
        roomCode,
        missingCombatIntent,
        structuredClone(roomDoc),
      );
      expect(combatRes).toEqual({
        ok: false,
        alreadySettled: true,
        reason: 'Intento già elaborato.',
      });
      expect(probeCombat.waves).toHaveLength(1);
      expect(probeCombat.waves[0]).not.toContain(
        `rooms/${roomCode}/players/plr_bob`,
      );
      expect(probeCombat.txUpdateCalls).toEqual([]);
      expect(probeCombat.txDeleteCalls).toEqual([]);
    });

    it('does not let rejected secretsRef or playerIds reads mask an already-settled intent and rethrows intentRef rejections', async () => {
      const roomCode = 'PIKA-4821';
      const { roomDoc, mapId, trainerTokenId } = makeRoomWithMapToken(roomCode);
      const secretsErr = makePermissionDeniedError();
      const playerErr = makePermissionDeniedError();
      let settledCalled = false;

      const probeSettled = setupWaveProbe(roomCode, {
        roomDoc,
        secretsError: secretsErr,
        playerErrors: { plr_alice: playerErr },
        intents: {},
      });

      const settledGuard: RoomTransactionIntentGuard = {
        intentRef: getRoomIntentDocRef(roomCode, 'int-settled-with-errors'),
        onAlreadySettled: () => {
          settledCalled = true;
        },
      };

      const res = await patchRoomMapTokenWithSheetTransaction(
        roomCode,
        mapId,
        trainerTokenId,
        { x: 10, y: 10 },
        {
          kind: 'player_trainer',
          targetPlayerId: 'plr_alice',
          trainerPatch: { money: 123 },
        },
        { role: 'master' },
        { intentGuard: settledGuard },
      );

      expect(res).toEqual({
        ok: false,
        mapState: null,
        reason: 'Intento già elaborato.',
      });
      expect(settledCalled).toBe(true);
      expect(probeSettled.waves).toHaveLength(1);

      // When intentRef itself rejects, rethrow its error without unhandled rejections from secretsRef
      const intentErr = makePermissionDeniedError();
      setupWaveProbe(roomCode, {
        roomDoc,
        intentError: intentErr,
        secretsError: secretsErr,
      });

      await expect(
        mutateRoomMapStateTransaction(roomCode, (prev) => prev, {
          publicOnly: false,
          intentGuard: {
            intentRef: getRoomIntentDocRef(roomCode, 'int-rejected'),
          },
        }),
      ).rejects.toBe(intentErr);
    });
  });

  describe('Transactional root playerIds index hydration & error propagation', () => {
    it('hydrates subcollection-only players from rawRoomDoc.playerIds in Wave 2 when Wave 1 prefetch misses a concurrent join (zero read-after-write)', async () => {
      const roomCode = 'PIKA-4821-7K9M-2X4Q';
      const baseRoom = makeTestRoomDoc({ roomCode });
      const bobEntry = structuredClone(baseRoom.players.plr_bob);
      bobEntry.playerId = 'plr_concurrent';
      bobEntry.authUid = 'concurrent-uid';
      bobEntry.trainerName = 'ConcurrentAsh';
      bobEntry.team[0].instanceId = 'concurrent-mon';

      // Root room doc has only host in `players`, but tracks `plr_concurrent` in `playerIds`
      const indexedRoomDoc: RoomDocument = {
        ...baseRoom,
        players: {
          [baseRoom.hostId]: baseRoom.players[baseRoom.hostId],
        },
        playerIds: [baseRoom.hostId, 'plr_concurrent'],
      };
      const subcollectionPlayers: Record<string, Record<string, unknown>> = {
        [baseRoom.hostId]: baseRoom.players[baseRoom.hostId] as unknown as Record<string, unknown>,
        plr_concurrent: bobEntry as unknown as Record<string, unknown>,
      };

      // 1. joinLiveRoom sees plr_concurrent in Wave 2 even when Wave 1 prefetch returned []
      authMocks.authInstance.currentUser = { uid: 'new-joiner-uid' };
      const probeJoin = setupWaveProbe(roomCode, {
        roomDoc: indexedRoomDoc,
        subcollectionPlayers,
        prefetchedPlayerIds: [],
      });
      await expect(
        joinLiveRoom({
          roomCode,
          playerId: 'plr_new_joiner',
          trainerName: 'ConcurrentAsh',
          trainerRank: 'rookie',
        }),
      ).rejects.toThrow();
      expect(probeJoin.waves).toHaveLength(2);
      expect(probeJoin.waves[1]).toContain(
        `rooms/${roomCode}/players/plr_concurrent`,
      );
      expect(probeJoin.readAfterWriteViolations).toEqual([]);

      // 2. bindRoomPlayerSeatTransaction sees plr_concurrent in Wave 2 and blocks duplicate seat binding
      authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };
      const unboundSeat = structuredClone(baseRoom.players.plr_alice);
      delete unboundSeat.authUid;
      const roomWithUnbound: RoomDocument = {
        ...indexedRoomDoc,
        playerIds: [baseRoom.hostId, 'plr_alice', 'plr_concurrent'],
      };
      const probeBind = setupWaveProbe(roomCode, {
        roomDoc: roomWithUnbound,
        subcollectionPlayers: {
          ...subcollectionPlayers,
          plr_alice: unboundSeat as unknown as Record<string, unknown>,
        },
        prefetchedPlayerIds: [],
      });
      const bindRes = await bindRoomPlayerSeatTransaction(
        roomCode,
        'plr_alice',
        'concurrent-uid',
      );
      expect(bindRes.ok).toBe(false);
      expect(probeBind.waves).toHaveLength(2);
      expect(probeBind.waves[1]).toContain(
        `rooms/${roomCode}/players/plr_concurrent`,
      );
      expect(probeBind.readAfterWriteViolations).toEqual([]);

      // 3. mutateRoomMapStateTransaction (allPlayers) hydrates plr_concurrent in Wave 2
      const probeMap = setupWaveProbe(roomCode, {
        roomDoc: indexedRoomDoc,
        subcollectionPlayers,
        prefetchedPlayerIds: [],
      });
      let sawConcurrentInMap = false;
      const mapRes = await mutateRoomMapStateTransaction(
        roomCode,
        (prev) => ({ ...prev, updatedAt: Date.now() }),
        {
          publicOnly: true,
          txValidation: {
            allPlayers: true,
            validate: (doc) => {
              sawConcurrentInMap = Boolean(doc.players.plr_concurrent);
              return { ok: sawConcurrentInMap };
            },
          },
        },
      );
      expect(mapRes).not.toBeNull();
      expect(sawConcurrentInMap).toBe(true);
      expect(probeMap.waves).toHaveLength(2);
      expect(probeMap.waves[1]).toContain(
        `rooms/${roomCode}/players/plr_concurrent`,
      );
      expect(probeMap.readAfterWriteViolations).toEqual([]);

      // 4. patchRoomMapTokenWithSheetTransaction (bare pokemon ref) hydrates plr_concurrent in Wave 2
      const { roomDoc: mapRoomDoc, mapId, pokemonTokenId } = makeRoomWithMapToken(roomCode);
      const indexedMapRoomDoc: RoomDocument = {
        ...mapRoomDoc,
        players: {
          [mapRoomDoc.hostId]: mapRoomDoc.players[mapRoomDoc.hostId],
        },
        playerIds: [mapRoomDoc.hostId, 'plr_concurrent'],
      };
      const probeSheet = setupWaveProbe(roomCode, {
        roomDoc: indexedMapRoomDoc,
        secretsDoc: { version: 1, scenes: {}, updatedAt: 1000 },
        subcollectionPlayers,
        prefetchedPlayerIds: [],
      });
      const sheetRes = await patchRoomMapTokenWithSheetTransaction(
        roomCode,
        mapId,
        pokemonTokenId,
        { x: 12, y: 14 },
        {
          kind: 'pokemon',
          refId: 'concurrent-mon',
          patch: { currentHp: 4 },
        },
        { role: 'master' },
      );
      expect(sheetRes.ok).toBe(true);
      expect(probeSheet.waves).toHaveLength(2);
      expect(probeSheet.waves[1]).toContain(
        `rooms/${roomCode}/players/plr_concurrent`,
      );
      expect(probeSheet.readAfterWriteViolations).toEqual([]);
      expect(
        probeSheet.txUpdateCalls.some(
          (call) => call.path === `rooms/${roomCode}/players/plr_concurrent`,
        ),
      ).toBe(true);
      expect(
        probeSheet.txUpdateCalls.some(
          (call) =>
            call.path === `rooms/${roomCode}` &&
            Object.keys(call.data).some((k) => k.startsWith('players.plr_concurrent')),
        ),
      ).toBe(false);

      // 5. restoreRoomFromSnapshotTransaction hydrates and cleans up plr_concurrent from rawRoomDoc.playerIds
      const parsedSnap = parseLiveRoomSnapshotJson(
        exportLiveRoomSnapshotJson(baseRoom),
      );
      if (!parsedSnap.ok) {
        throw new Error(`Unexpected invalid snapshot: ${parsedSnap.error}`);
      }
      const probeRestore = setupWaveProbe(roomCode, {
        roomDoc: indexedRoomDoc,
        subcollectionPlayers,
        prefetchedPlayerIds: [],
      });
      const restoreRes = await restoreRoomFromSnapshotTransaction(
        roomCode,
        parsedSnap.snapshot,
        { offloadMapAssets: false },
      );
      expect(restoreRes.ok).toBe(true);
      expect(probeRestore.waves).toHaveLength(2);
      expect(probeRestore.waves[1]).toContain(
        `rooms/${roomCode}/players/plr_concurrent`,
      );
      expect(probeRestore.txDeleteCalls).toContain(
        `rooms/${roomCode}/players/plr_concurrent`,
      );
      expect(probeRestore.readAfterWriteViolations).toEqual([]);
    });

    it('aborts cleanly on legacy rooms without playerIds when getDocs fails, while indexed rooms succeed via Wave 2', async () => {
      const roomCode = 'PIKA-4821-7K9M-2X4Q';
      const legacyRoomDoc = makeTestRoomDoc({ roomCode });
      delete legacyRoomDoc.playerIds;
      const networkErr = Object.assign(new Error('Network unavailable'), {
        code: 'unavailable',
      });

      // Legacy room without playerIds: getDocs failure propagates cleanly (no writes)
      const probeLegacy = setupWaveProbe(roomCode, {
        roomDoc: legacyRoomDoc,
        subcollectionPlayers: {},
      });
      firestoreMocks.getDocs.mockRejectedValueOnce(networkErr);
      await expect(
        bindRoomPlayerSeatTransaction(roomCode, 'plr_alice', 'uid-new-alice'),
      ).rejects.toBe(networkErr);
      expect(probeLegacy.txUpdateCalls).toEqual([]);
      expect(probeLegacy.txSetCalls).toEqual([]);
      expect(probeLegacy.readAfterWriteViolations).toEqual([]);

      // Indexed room WITH playerIds: getDocs failure falls back to authoritative rawRoomDoc.playerIds
      const indexedRoomDoc: RoomDocument = {
        ...structuredClone(legacyRoomDoc),
        playerIds: [legacyRoomDoc.hostId, 'plr_alice', 'plr_bob'],
      };
      delete indexedRoomDoc.players.plr_alice.authUid;
      const subPlayers: Record<string, Record<string, unknown>> = {
        [legacyRoomDoc.hostId]: indexedRoomDoc.players[legacyRoomDoc.hostId] as unknown as Record<string, unknown>,
        plr_alice: indexedRoomDoc.players.plr_alice as unknown as Record<string, unknown>,
        plr_bob: indexedRoomDoc.players.plr_bob as unknown as Record<string, unknown>,
      };
      const probeIndexed = setupWaveProbe(roomCode, {
        roomDoc: indexedRoomDoc,
        subcollectionPlayers: subPlayers,
      });
      firestoreMocks.getDocs.mockRejectedValueOnce(networkErr);
      const res = await bindRoomPlayerSeatTransaction(
        roomCode,
        'plr_alice',
        'uid-new-alice',
      );
      expect(res.ok).toBe(true);
      expect(probeIndexed.waves).toHaveLength(2);
      expect(probeIndexed.waves[1]).toContain(
        `rooms/${roomCode}/players/plr_bob`,
      );
      expect(probeIndexed.readAfterWriteViolations).toEqual([]);
    });
  });
});
