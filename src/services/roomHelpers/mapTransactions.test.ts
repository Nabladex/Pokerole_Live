import { beforeEach, describe, expect, it, vi } from 'vitest';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  onSnapshot: vi.fn(),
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
  buildFreshRoomDocument,
  executeRoomMapActionTransaction,
  mutateRoomMapStateTransaction,
} from '../roomService';
import {
  MapAuthorizationError,
  createDefaultRoomMapState,
  type RoomDocument,
} from './index';
import { patchRoomMapFogCells } from '../../store/liveRoomRuntime';
import { useRoomStore } from '../../store/useRoomStore';
import type { MapToken } from '../../types';

function makeRoomDoc(roomCode: string, withMapState = true): RoomDocument {
  const doc = buildFreshRoomDocument({
    roomCode,
    hostId: 'master-1',
    masterUid: 'test-anon-uid',
    trainerName: 'Master',
    trainerRank: 'starter',
    defenseMode: 'videogame',
    patchId: 'patch-init',
    now: 1000,
  });
  if (!withMapState) {
    delete doc.mapState;
  }
  return doc;
}

describe('map transaction and store wrappers', () => {
  beforeEach(async () => {
    firestoreMocks.runTransaction.mockReset();
    firestoreMocks.updateDoc.mockReset();
    firestoreMocks.updateDoc.mockResolvedValue(undefined);
    firestoreMocks.onSnapshot.mockReset();
    authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };

    await useRoomStore.getState().leaveRoom();
    useRoomStore.setState({
      playerId: 'master-1',
      roomCode: null,
      role: null,
      status: 'disconnected',
      roomDoc: null,
      errorMessage: null,
    });
  });

  describe('mutateRoomMapStateTransaction', () => {
    it('returns null without updating Firestore when the room document does not exist', async () => {
      const txUpdate = vi.fn();
      firestoreMocks.runTransaction.mockImplementation(
        async (_db: unknown, callback: (tx: unknown) => Promise<unknown>) =>
          callback({
            get: vi.fn(async () => ({ exists: () => false })),
            update: txUpdate,
          }),
      );

      const res = await mutateRoomMapStateTransaction('PIKA-4040', (prev) => prev);
      expect(res).toBeNull();
      expect(txUpdate).not.toHaveBeenCalled();
    });

    it('bootstraps default mapState when doc.mapState is absent and strips invalid keys on write', async () => {
      const roomDoc = makeRoomDoc('PIKA-1234', false);
      const txUpdate = vi.fn();
      firestoreMocks.runTransaction.mockImplementation(
        async (_db: unknown, callback: (tx: unknown) => Promise<unknown>) =>
          callback({
            get: vi.fn(async () => ({
              exists: () => true,
              data: () => roomDoc,
            })),
            update: txUpdate,
          }),
      );

      const next = await mutateRoomMapStateTransaction('pika-1234', (prev) => ({
        ...prev,
        round: NaN,
        maps: prev.maps.map((scene) =>
          scene.id === 'map_bosco_smeraldo'
            ? {
                ...scene,
                terrain: {
                  NaN_Infinity: 'rock',
                  '-1_0': 'tree',
                  '99_99': 'water',
                  '1_1': 'tree',
                },
                fogCells: ['bad', '99_99', '0_0'],
              }
            : scene,
        ),
      }));

      expect(next).not.toBeNull();
      expect(next!.maps).toHaveLength(3);
      expect(next!.round).toBe(1);
      const bosco = next!.maps.find((m) => m.id === 'map_bosco_smeraldo')!;
      expect(bosco.terrain).toEqual({ '1_1': 'tree' });
      expect(bosco.fogCells).toEqual(['0_0']);

      expect(txUpdate).toHaveBeenCalledTimes(1);
      const writtenPayload = txUpdate.mock.calls[0][1] as {
        mapState: typeof next;
        updatedAt: number;
      };
      const persistedBosco = writtenPayload.mapState!.maps.find(
        (m) => m.id === 'map_bosco_smeraldo',
      )!;
      expect(persistedBosco.terrain).toEqual({ '1_1': 'tree' });
      expect(persistedBosco.fogCells).toEqual(['0_0']);
    });
  });

  describe('executeRoomMapActionTransaction', () => {
    it('blocks non-master actors from master-only actions before opening a transaction', async () => {
      await expect(
        executeRoomMapActionTransaction(
          'PIKA-1234',
          {
            kind: 'toggle_terrain_cell',
            mapId: 'map_bosco_smeraldo',
            col: 1,
            row: 1,
            terrainKind: 'rock',
          },
          { role: 'player', playerId: 'player-1' },
        ),
      ).rejects.toThrow(MapAuthorizationError);
      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

      await expect(
        executeRoomMapActionTransaction(
          'PIKA-1234',
          {
            kind: 'move_token',
            mapId: 'map_bosco_smeraldo',
            tokenId: 'tok_1',
            x: 20,
            y: 20,
          },
          { role: 'player', playerId: null },
        ),
      ).rejects.toThrow(MapAuthorizationError);
      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    });

    it('applies explicit map actions and persists normalized state to Firestore', async () => {
      const roomDoc = makeRoomDoc('PIKA-1234', true);
      roomDoc.mapState = createDefaultRoomMapState(1000);
      const txUpdate = vi.fn();
      firestoreMocks.runTransaction.mockImplementation(
        async (_db: unknown, callback: (tx: unknown) => Promise<unknown>) =>
          callback({
            get: vi.fn(async () => ({
              exists: () => true,
              data: () => roomDoc,
            })),
            update: txUpdate,
          }),
      );

      const res = await executeRoomMapActionTransaction(
        'PIKA-1234',
        {
          kind: 'set_fog_cells',
          mapId: 'map_bosco_smeraldo',
          fogCells: ['bad', '99_99', '0_0', '0_0'],
          fogEnabled: true,
        },
        { role: 'master', playerId: 'master-1' },
      );

      expect(res).not.toBeNull();
      const bosco = res!.maps.find((m) => m.id === 'map_bosco_smeraldo')!;
      expect(bosco.fogEnabled).toBe(true);
      expect(bosco.fogCells).toEqual(['0_0']);
      expect(txUpdate).toHaveBeenCalledTimes(1);
    });
  });

  describe('useRoomStore explicit map action wrappers', () => {
    it('returns false when disconnected (no roomCode)', async () => {
      const okSetActive = await useRoomStore
        .getState()
        .setRoomActiveMap('map_bosco_smeraldo');
      const okTerrain = await useRoomStore
        .getState()
        .toggleRoomMapTerrainCell('map_bosco_smeraldo', 1, 1, 'rock');
      const okFog = await useRoomStore
        .getState()
        .setRoomMapFogCells('map_bosco_smeraldo', ['0_0'], true);
      const okPatchFog = await patchRoomMapFogCells(
        'map_bosco_smeraldo',
        ['0_0'],
        [],
        true,
      );

      expect(okSetActive).toBe(false);
      expect(okTerrain).toBe(false);
      expect(okFog).toBe(false);
      expect(okPatchFog).toBe(false);
      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
    });

    it('clears prior errorMessage on success and returns true', async () => {
      const roomDoc = makeRoomDoc('PIKA-5678', true);
      firestoreMocks.runTransaction.mockImplementation(
        async (_db: unknown, callback: (tx: unknown) => Promise<unknown>) =>
          callback({
            get: vi.fn(async () => ({
              exists: () => true,
              data: () => roomDoc,
            })),
            update: vi.fn(),
          }),
      );

      useRoomStore.setState({
        roomCode: 'PIKA-5678',
        role: 'master',
        playerId: 'master-1',
        status: 'connected',
        roomDoc,
        errorMessage: 'Errore precedente',
      });

      const ok = await useRoomStore
        .getState()
        .setRoomMapFogCells('map_bosco_smeraldo', ['0_0', '99_99'], true);
      expect(ok).toBe(true);
      expect(useRoomStore.getState().errorMessage).toBeNull();

      useRoomStore.setState({ errorMessage: 'Altro errore' });
      const okPatch = await patchRoomMapFogCells(
        'map_bosco_smeraldo',
        ['1_1', '99_99'],
        [],
        true,
      );
      expect(okPatch).toBe(true);
      expect(useRoomStore.getState().errorMessage).toBeNull();
    });

    it('returns false when transaction resolves to null (missing room document)', async () => {
      const roomDoc = makeRoomDoc('PIKA-5678', true);
      firestoreMocks.runTransaction.mockImplementation(
        async (_db: unknown, callback: (tx: unknown) => Promise<unknown>) =>
          callback({
            get: vi.fn(async () => ({ exists: () => false })),
            update: vi.fn(),
          }),
      );

      useRoomStore.setState({
        roomCode: 'PIKA-5678',
        role: 'master',
        playerId: 'master-1',
        status: 'connected',
        roomDoc,
        errorMessage: null,
      });

      const token: MapToken = {
        id: 'tok_1',
        kind: 'pokemon',
        name: 'Pikachu',
        affiliation: 'ally',
        x: 50,
        y: 50,
        size: 1,
        currentHp: 6,
        maxHp: 6,
        movementCells: 4,
        initiative: 10,
        statuses: [],
      };
      const ok = await useRoomStore
        .getState()
        .upsertRoomMapToken('map_bosco_smeraldo', token);
      expect(ok).toBe(false);
    });

    it('captures Firestore errors into errorMessage and returns false', async () => {
      const roomDoc = makeRoomDoc('PIKA-5678', true);
      firestoreMocks.runTransaction.mockRejectedValue(
        Object.assign(new Error('permission-denied'), {
          code: 'permission-denied',
        }),
      );

      useRoomStore.setState({
        roomCode: 'PIKA-5678',
        role: 'master',
        playerId: 'master-1',
        status: 'connected',
        roomDoc,
        errorMessage: null,
      });

      const ok = await useRoomStore.getState().advanceRoomMapTurn();
      expect(ok).toBe(false);
      expect(useRoomStore.getState().errorMessage).toBeTruthy();
    });
  });
});
