import { beforeEach, describe, expect, it, vi } from 'vitest';

const appMocks = vi.hoisted(() => ({
  initializeApp: vi.fn(),
  getApps: vi.fn(),
  getApp: vi.fn(),
}));

const firestoreInitMocks = vi.hoisted(() => ({
  getFirestore: vi.fn(),
}));

const authMocks = vi.hoisted(() => ({
  authInstance: { currentUser: null as { uid: string } | null },
  initializeAuth: vi.fn(),
  signInAnonymously: vi.fn(),
}));

vi.mock('firebase/app', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/app')>();
  appMocks.initializeApp.mockImplementation((...args: Parameters<typeof actual.initializeApp>) =>
    actual.initializeApp(...args),
  );
  appMocks.getApps.mockImplementation(() => actual.getApps());
  appMocks.getApp.mockImplementation((...args: Parameters<typeof actual.getApp>) =>
    actual.getApp(...args),
  );
  return {
    ...actual,
    initializeApp: (...args: unknown[]) =>
      appMocks.initializeApp(...(args as [])),
    getApps: () => appMocks.getApps(),
    getApp: (...args: unknown[]) => appMocks.getApp(...(args as [])),
  };
});

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  firestoreInitMocks.getFirestore.mockImplementation(
    (...args: Parameters<typeof actual.getFirestore>) =>
      actual.getFirestore(...args),
  );
  return {
    ...actual,
    getFirestore: (...args: unknown[]) =>
      firestoreInitMocks.getFirestore(...(args as [])),
  };
});

vi.mock('firebase/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/auth')>();
  authMocks.initializeAuth.mockImplementation(() => authMocks.authInstance);
  return {
    ...actual,
    initializeAuth: (...args: unknown[]) =>
      authMocks.initializeAuth(...(args as [])),
    signInAnonymously: (...args: unknown[]) =>
      authMocks.signInAnonymously(...(args as [])),
  };
});

import {
  browserLocalPersistence,
  indexedDBLocalPersistence,
  inMemoryPersistence,
} from 'firebase/auth';
import {
  ensureFirebaseAuth,
  getCurrentAuthUid,
  getFirebaseAuth,
  getFirebaseDb,
  getRoomDocRef,
} from './firebase';

describe('firebase service helpers', () => {
  it('does not call initializeApp, getFirestore, or initializeAuth at module evaluation time', () => {
    expect(appMocks.initializeApp).not.toHaveBeenCalled();
    expect(firestoreInitMocks.getFirestore).not.toHaveBeenCalled();
    expect(authMocks.initializeAuth).not.toHaveBeenCalled();
  });

  it('initializes Auth lazily with IndexedDB, localStorage, and in-memory persistence and no popup resolver', () => {
    const first = getFirebaseAuth();
    const second = getFirebaseAuth();

    expect(first).toBe(authMocks.authInstance);
    expect(second).toBe(first);
    expect(authMocks.initializeAuth).toHaveBeenCalledTimes(1);
    const [appArg, depsArg] = authMocks.initializeAuth.mock.calls[0] as [
      unknown,
      { persistence?: unknown[]; popupRedirectResolver?: unknown },
    ];
    expect(appArg).toBeDefined();
    expect(depsArg).toEqual({
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        inMemoryPersistence,
      ],
    });
    expect(depsArg.popupRedirectResolver).toBeUndefined();
  });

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
      expect(authMocks.signInAnonymously).toHaveBeenCalledWith(
        getFirebaseAuth(),
      );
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
    it('getRoomDocRef returns a document reference for rooms/<roomCode>', () => {
      const docRef = getRoomDocRef('PIKA-4821');
      expect(docRef.id).toBe('PIKA-4821');
      expect(docRef.path).toBe('rooms/PIKA-4821');
      expect(docRef.firestore).toBe(getFirebaseDb());
    });
  });
});
