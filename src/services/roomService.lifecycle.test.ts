import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  assertNoUndefinedDeep,
  createAuthMocks,
  createFirestoreMocks,
  makeTestRoomDoc,
  resetFirestoreAndAuthMocks,
} from './firestoreTestHarness';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  onSnapshot: vi.fn(),
}));

const authMocks = vi.hoisted(() => ({
  authInstance: { currentUser: { uid: 'test-anon-uid' } as { uid: string } | null },
  signInAnonymously: vi.fn(async () => ({ user: { uid: 'test-anon-uid' } })),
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
  ANONYMOUS_AUTH_UNAVAILABLE_ERROR,
  areSyncValuesEqual,
  createLiveRoom,
  formatFirestoreError,
  patchRoomMasterBattleOptions,
  subscribeToRoom,
} from './roomService';
import { isValidRoomCode } from './roomHelpers';

describe('roomService lifecycle, subscription, and direct update helpers', () => {
  beforeEach(() => {
    resetFirestoreAndAuthMocks(firestoreMocks, authMocks);
  });

  describe('harness factories sanity check', () => {
    it('creates isolated firestore and auth mocks', () => {
      const fMocks = createFirestoreMocks();
      const aMocks = createAuthMocks('custom-uid');
      expect(typeof fMocks.runTransaction).toBe('function');
      expect(aMocks.authInstance.currentUser?.uid).toBe('custom-uid');
    });
  });

  describe('formatFirestoreError', () => {
    it('maps all 5 known Firestore error codes to Italian messages', () => {
      expect(formatFirestoreError({ code: 'permission-denied' })).toContain(
        'Permessi Firestore insufficienti',
      );
      expect(formatFirestoreError({ code: 'unavailable' })).toContain(
        'Connessione a Firebase non disponibile',
      );
      expect(formatFirestoreError({ code: 'not-found' })).toContain(
        'Stanza non trovata',
      );
      expect(formatFirestoreError({ code: 'deadline-exceeded' })).toContain(
        'Timeout nella connessione',
      );
      expect(formatFirestoreError({ code: 'already-exists' })).toContain(
        'Codice stanza già occupato',
      );
    });

    it('falls back to Error.message for unmapped error codes or plain Errors', () => {
      const codedErr = Object.assign(new Error('Custom network issue'), {
        code: 'internal',
      });
      expect(formatFirestoreError(codedErr)).toBe('Custom network issue');
      expect(formatFirestoreError(new Error('Plain error'))).toBe('Plain error');
    });

    it('returns the generic fallback message for empty Errors and non-Error values', () => {
      const generic = 'Errore imprevisto durante la sincronizzazione con Firebase.';
      expect(formatFirestoreError(new Error(''))).toBe(generic);
      expect(formatFirestoreError({ code: 'unknown-code' })).toBe(generic);
      expect(formatFirestoreError(null)).toBe(generic);
      expect(formatFirestoreError('string-error')).toBe(generic);
    });
  });

  describe('createLiveRoom', () => {
    it('creates a clean room on the first attempt with normalized trainer name and masterUid', async () => {
      const txSet = vi.fn();
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: vi.fn(async () => ({ exists: () => false })),
            set: txSet,
          }),
      );

      const res = await createLiveRoom({
        hostId: 'plr_host',
        trainerName: '   ',
        trainerRank: 'master',
        defenseMode: 'videogame',
      });

      expect(isValidRoomCode(res.roomCode)).toBe(true);
      expect(res.roomDoc.roomCode).toBe(res.roomCode);
      expect(res.roomDoc.hostId).toBe('plr_host');
      expect(res.roomDoc.masterUid).toBe('test-anon-uid');
      expect(res.roomDoc.players.plr_host.trainerName).toBe('Master');
      expect(res.roomDoc.players.plr_host.role).toBe('master');
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
      expect(txSet).toHaveBeenCalledTimes(2);
      assertNoUndefinedDeep(txSet.mock.calls[0][1]);
      assertNoUndefinedDeep(txSet.mock.calls[1][1]);
    });

    it('retries on room code collisions and succeeds when a free code is found', async () => {
      const txSet = vi.fn();
      let attempts = 0;
      firestoreMocks.runTransaction.mockImplementation(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
          attempts += 1;
          const exists = attempts < 3;
          return cb({
            get: vi.fn(async () => ({ exists: () => exists })),
            set: txSet,
          });
        },
      );

      const res = await createLiveRoom({
        hostId: 'plr_host',
        trainerName: 'Prof. Oak',
        trainerRank: 'master',
        defenseMode: 'tabletop',
      });

      expect(attempts).toBe(3);
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(3);
      expect(txSet).toHaveBeenCalledTimes(2);
      expect(res.roomDoc.players.plr_host.trainerName).toBe('Prof. Oak');
      expect(res.roomDoc.defenseMode).toBe('tabletop');
    });

    it('throws after exhausting all 5 collision retry attempts', async () => {
      const txSet = vi.fn();
      firestoreMocks.runTransaction.mockImplementation(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: vi.fn(async () => ({ exists: () => true })),
            set: txSet,
          }),
      );

      await expect(
        createLiveRoom({
          hostId: 'plr_host',
          trainerName: 'Master',
          trainerRank: 'master',
          defenseMode: 'videogame',
        }),
      ).rejects.toThrow('Impossibile generare un codice stanza univoco. Riprova.');

      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(5);
      expect(txSet).not.toHaveBeenCalled();
    });

    it('falls back to ensureFirebaseAuth when currentUser is null and throws when auth fails', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      authMocks.authInstance.currentUser = null;
      authMocks.signInAnonymously.mockRejectedValueOnce(
        new Error('auth/operation-not-allowed'),
      );

      await expect(
        createLiveRoom({
          hostId: 'plr_host',
          trainerName: 'Master',
          trainerRank: 'master',
          defenseMode: 'videogame',
        }),
      ).rejects.toThrow(ANONYMOUS_AUTH_UNAVAILABLE_ERROR);

      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    });
  });

  describe('subscribeToRoom', () => {
    it('normalizes roomCode, enables metadata changes, forwards snapshots and errors, and returns unsubscribe', () => {
      const unsubscribe = vi.fn();
      let capturedNext: ((snap: unknown) => void) | null = null;
      let capturedError: ((err: unknown) => void) | null = null;
      let capturedRef: { id?: string } | null = null;
      let capturedOptions: unknown = null;

      firestoreMocks.onSnapshot.mockImplementationOnce(
        (
          ref: { id?: string },
          options: unknown,
          next: (snap: unknown) => void,
          error: (err: unknown) => void,
        ) => {
          capturedRef = ref;
          capturedOptions = options;
          capturedNext = next;
          capturedError = error;
          return unsubscribe;
        },
      );

      const onData = vi.fn();
      const onError = vi.fn();

      const unsub = subscribeToRoom('  pika-4821  ', onData, onError);

      expect(unsub).toBe(unsubscribe);
      expect((capturedRef as { id?: string } | null)?.id).toBe('PIKA-4821');
      expect(capturedOptions).toEqual({ includeMetadataChanges: true });

      const rawDoc = makeTestRoomDoc();
      capturedNext!({
        exists: () => true,
        data: () => rawDoc,
        metadata: { fromCache: true, hasPendingWrites: true },
      });

      expect(onData).toHaveBeenCalledTimes(1);
      const firstEvent = onData.mock.calls[0][0];
      expect(firstEvent.exists).toBe(true);
      expect(firstEvent.fromCache).toBe(true);
      expect(firstEvent.hasPendingWrites).toBe(true);
      expect(firstEvent.data?.roomCode).toBe('PIKA-4821');

      capturedNext!({
        exists: () => false,
        data: () => undefined,
        metadata: { fromCache: false, hasPendingWrites: false },
      });

      expect(onData).toHaveBeenCalledTimes(2);
      expect(onData.mock.calls[1][0]).toEqual({
        exists: false,
        data: null,
        fromCache: false,
        hasPendingWrites: false,
      });

      const boom = new Error('permission-denied');
      capturedError!(boom);
      expect(onError).toHaveBeenCalledWith(boom);
    });
  });

  describe('areSyncValuesEqual', () => {
    it('compares primitives, NaN, null/undefined, arrays, and objects ignoring undefined keys', () => {
      expect(areSyncValuesEqual(1, 1)).toBe(true);
      expect(areSyncValuesEqual(NaN, NaN)).toBe(true);
      expect(areSyncValuesEqual(null, undefined)).toBe(false);
      expect(areSyncValuesEqual(1, '1')).toBe(false);

      expect(areSyncValuesEqual([1, { a: 2 }], [1, { a: 2 }])).toBe(true);
      expect(areSyncValuesEqual([1, 2], [1, 2, 3])).toBe(false);
      expect(areSyncValuesEqual([1, 2], [1, 3])).toBe(false);
      expect(areSyncValuesEqual([1], { 0: 1 })).toBe(false);

      expect(
        areSyncValuesEqual({ a: 1, b: undefined }, { a: 1 }),
      ).toBe(true);
      expect(areSyncValuesEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false);
      expect(areSyncValuesEqual({ a: 1 }, { b: 1 })).toBe(false);
      expect(areSyncValuesEqual({ a: { x: 1 } }, { a: { x: 2 } })).toBe(false);
    });
  });

  describe('patchRoomMasterBattleOptions', () => {
    it('short-circuits without calling runTransaction or updateDoc when patch is empty', async () => {
      await patchRoomMasterBattleOptions('pika-4821', {});
      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();
      expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    });

    it('writes mapped arena battle option fields inside runTransaction with updatedAt and normalized roomCode', async () => {
      const txUpdate = vi.fn();
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: vi.fn(async () => ({
              exists: () => true,
              data: () => makeTestRoomDoc({ roomCode: 'PIKA-4821' }),
            })),
            update: txUpdate,
          }),
      );

      await patchRoomMasterBattleOptions(' pika-4821 ', {
        allowFreeTransformations: true,
        hideMoveEffectiveness: false,
        freePokeballs: true,
      });

      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
      expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
      expect(txUpdate).toHaveBeenCalledTimes(1);
      const [ref, payload] = txUpdate.mock.calls[0] as [
        { id?: string },
        Record<string, unknown>,
      ];
      expect(ref.id).toBe('PIKA-4821');
      expect(payload['arena.allowFreeTransformations']).toBe(true);
      expect(payload['arena.hideMoveEffectiveness']).toBe(false);
      expect(payload['arena.freePokeballs']).toBe(true);
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });

    it('exits cleanly without calling tx.update when the room document does not exist', async () => {
      const txUpdate = vi.fn();
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) =>
          cb({
            get: vi.fn(async () => ({
              exists: () => false,
              data: () => undefined,
            })),
            update: txUpdate,
          }),
      );

      await expect(
        patchRoomMasterBattleOptions('pika-4821', {
          allowFreeTransformations: true,
        }),
      ).resolves.toBeUndefined();

      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
      expect(txUpdate).not.toHaveBeenCalled();
      expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    });
  });
});
