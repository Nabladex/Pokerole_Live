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
  grantRoomGroupRewardTransaction,
  joinLiveRoom,
  markRoomPokedexTransaction,
  mutateRoomMapStateTransaction,
  patchRoomMapTokenWithSheetTransaction,
  releaseRoomPlayerSeatTransaction,
  restoreRoomFromSnapshotTransaction,
  updateOwnPlayerEntryTransaction,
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
  subcollectionPlayers?: Record<string, Record<string, unknown>>;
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
          const playerPrefix = `rooms/${roomCode}/players/`;
          if (path.startsWith(playerPrefix)) {
            const pid = path.slice(playerPrefix.length);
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
});
