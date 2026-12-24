import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, type Auth } from 'firebase/auth';
import {
  collection,
  doc,
  getFirestore,
  type CollectionReference,
  type DocumentReference,
  type DocumentData,
} from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: 'AIzaSyDO6Lxi4ULSAkbh7_UojIL4tcUTOf8uHBM',
  authDomain: 'pokerole---live.firebaseapp.com',
  projectId: 'pokerole---live',
  storageBucket: 'pokerole---live.firebasestorage.app',
  messagingSenderId: '832657544336',
  appId: '1:832657544336:web:4f517760827bb9effeb415',
};

export const firebaseApp =
  getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const db = getFirestore(firebaseApp);
export const auth: Auth = getAuth(firebaseApp);

let pendingAuthPromise: Promise<string | null> | null = null;

export function getCurrentAuthUid(): string | null {
  try {
    return auth.currentUser?.uid ?? null;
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
  pendingAuthPromise = signInAnonymously(auth)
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

export function getRoomsCollectionRef(): CollectionReference<DocumentData> {
  return collection(db, ROOMS_COLLECTION);
}

export function getRoomDocRef(roomCode: string): DocumentReference<DocumentData> {
  return doc(db, ROOMS_COLLECTION, roomCode);
}
