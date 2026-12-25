import { beforeEach, describe, expect, it, vi } from 'vitest';

const authMocks = vi.hoisted(() => ({
  authInstance: { currentUser: null as { uid: string } | null },
  signInAnonymously: vi.fn(),
}));

vi.mock('firebase/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/auth')>();
  return {
    ...actual,
    getAuth: () => authMocks.authInstance,
    signInAnonymously: (...args: unknown[]) =>
      authMocks.signInAnonymously(...(args as [])),
  };
});

import {
  ROOMS_COLLECTION,
  auth,
  db,
  ensureFirebaseAuth,
  getCurrentAuthUid,
  getRoomDocRef,
  getRoomsCollectionRef,
} from './firebase';

describe('firebase service helpers', () => {
  beforeEach(() => {
    Object.defineProperty(authMocks.authInstance, 'currentUser', {
      value: null,
      writable: true,
      configurable: true,
    });
    authMocks.signInAnonymously.mockReset();
  });

  describe('getCurrentAuthUid', () => {
    it('returns the current user uid when authenticated', () => {
      authMocks.authInstance.currentUser = { uid: 'uid-existing-123' };
      expect(getCurrentAuthUid()).toBe('uid-existing-123');
    });

    it('returns null when no user is signed in', () => {
      authMocks.authInstance.currentUser = null;
      expect(getCurrentAuthUid()).toBeNull();
    });

    it('returns null gracefully if reading auth.currentUser throws', () => {
      Object.defineProperty(authMocks.authInstance, 'currentUser', {
        get() {
          throw new Error('auth unavailable');
        },
        configurable: true,
      });

      expect(getCurrentAuthUid()).toBeNull();
    });
  });

  describe('ensureFirebaseAuth', () => {
    it('returns existing currentUser uid without calling signInAnonymously', async () => {
      authMocks.authInstance.currentUser = { uid: 'already-signed-in' };

      const uid = await ensureFirebaseAuth();

      expect(uid).toBe('already-signed-in');
      expect(authMocks.signInAnonymously).not.toHaveBeenCalled();
    });

    it('signs in anonymously when no user exists and returns uid', async () => {
      authMocks.signInAnonymously.mockResolvedValueOnce({
        user: { uid: 'anon-uid-42' },
      });

      const uid = await ensureFirebaseAuth();

      expect(uid).toBe('anon-uid-42');
      expect(authMocks.signInAnonymously).toHaveBeenCalledTimes(1);
      expect(authMocks.signInAnonymously).toHaveBeenCalledWith(auth);
    });

    it('returns null when signInAnonymously resolves without a user uid', async () => {
      authMocks.signInAnonymously.mockResolvedValueOnce({ user: null });

      const uid = await ensureFirebaseAuth();

      expect(uid).toBeNull();
      expect(authMocks.signInAnonymously).toHaveBeenCalledTimes(1);
    });

    it('deduplicates concurrent sign-in requests into a single signInAnonymously call', async () => {
      let resolveSignIn: ((value: { user: { uid: string } }) => void) | null =
        null;
      authMocks.signInAnonymously.mockImplementationOnce(
        () =>
          new Promise<{ user: { uid: string } }>((resolve) => {
            resolveSignIn = resolve;
          }),
      );

      const p1 = ensureFirebaseAuth();
      const p2 = ensureFirebaseAuth();
      const p3 = ensureFirebaseAuth();

      expect(authMocks.signInAnonymously).toHaveBeenCalledTimes(1);

      resolveSignIn!({ user: { uid: 'deduped-uid-99' } });
      const results = await Promise.all([p1, p2, p3]);

      expect(results).toEqual([
        'deduped-uid-99',
        'deduped-uid-99',
        'deduped-uid-99',
      ]);
      expect(authMocks.signInAnonymously).toHaveBeenCalledTimes(1);
    });

    it('falls back to null on sign-in failure and clears pendingAuthPromise for subsequent retry', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      authMocks.signInAnonymously
        .mockRejectedValueOnce(new Error('auth/operation-not-allowed'))
        .mockResolvedValueOnce({ user: { uid: 'recovered-uid-7' } });

      const firstAttempt = await ensureFirebaseAuth();
      expect(firstAttempt).toBeNull();
      expect(warnSpy).toHaveBeenCalledTimes(1);

      const secondAttempt = await ensureFirebaseAuth();
      expect(secondAttempt).toBe('recovered-uid-7');
      expect(authMocks.signInAnonymously).toHaveBeenCalledTimes(2);

      warnSpy.mockRestore();
    });
  });

  describe('Firestore reference helpers', () => {
    it('getRoomsCollectionRef returns a collection reference for rooms', () => {
      const colRef = getRoomsCollectionRef();
      expect(colRef.id).toBe(ROOMS_COLLECTION);
      expect(colRef.path).toBe('rooms');
      expect(colRef.firestore).toBe(db);
    });

    it('getRoomDocRef returns a document reference for rooms/<roomCode>', () => {
      const docRef = getRoomDocRef('PIKA-4821');
      expect(docRef.id).toBe('PIKA-4821');
      expect(docRef.path).toBe('rooms/PIKA-4821');
      expect(docRef.firestore).toBe(db);
    });
  });
});
