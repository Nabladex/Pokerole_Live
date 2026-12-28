import {
  getApp,
  getApps,
  initializeApp,
  type FirebaseApp,
} from 'firebase/app';
import {
  browserLocalPersistence,
  indexedDBLocalPersistence,
  initializeAuth,
  inMemoryPersistence,
  signInAnonymously,
  type Auth,
} from 'firebase/auth';
import {
  doc,
  getFirestore,
  type DocumentData,
  type DocumentReference,
  type Firestore,
} from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyDO6Lxi4ULSAkbh7_UojIL4tcUTOf8uHBM',
  authDomain: 'pokerole---live.firebaseapp.com',
  projectId: 'pokerole---live',
  storageBucket: 'pokerole---live.firebasestorage.app',
  messagingSenderId: '832657544336',
  appId: '1:832657544336:web:4f517760827bb9effeb415',
};

let cachedFirebaseApp: FirebaseApp | null = null;
let cachedDb: Firestore | null = null;
let cachedAuth: Auth | null = null;

function getFirebaseApp(): FirebaseApp {
  if (!cachedFirebaseApp) {
    cachedFirebaseApp =
      getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }
  return cachedFirebaseApp;
}

export function getFirebaseDb(): Firestore {
  if (!cachedDb) {
    cachedDb = getFirestore(getFirebaseApp());
  }
  return cachedDb;
}

export function getFirebaseAuth(): Auth {
  if (!cachedAuth) {
    cachedAuth = initializeAuth(getFirebaseApp(), {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        inMemoryPersistence,
      ],
    });
  }
  return cachedAuth;
}

let pendingAuthPromise: Promise<string | null> | null = null;

export function getCurrentAuthUid(): string | null {
  try {
    return getFirebaseAuth().currentUser?.uid ?? null;
  } catch {
    return null;
  }
}

/**
 * Ensures the client holds a Firebase Anonymous Auth session.
 * Deduplicates concurrent calls and gracefully falls back to `null`
 * if Anonymous Auth is disabled in Firebase Console or unavailable in tests/offline.
 */
export async function ensureFirebaseAuth(): Promise<string | null> {
  const existing = getCurrentAuthUid();
  if (existing) return existing;
  if (pendingAuthPromise) return pendingAuthPromise;
  pendingAuthPromise = signInAnonymously(getFirebaseAuth())
    .then((cred) => cred.user?.uid ?? null)
    .catch((err: unknown) => {
      console.warn(
        '[Firebase Auth] Accesso anonimo non disponibile (verifica che Anonymous Auth sia abilitato su Firebase Console):',
        err,
      );
      return null;
    })
    .finally(() => {
      pendingAuthPromise = null;
    });
  return pendingAuthPromise;
}

export const ROOMS_COLLECTION = 'rooms';

export function getRoomDocRef(roomCode: string): DocumentReference<DocumentData> {
  return doc(getFirebaseDb(), ROOMS_COLLECTION, roomCode);
}
